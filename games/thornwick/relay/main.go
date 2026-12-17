// Command relay is the multiplayer relay of Thornwick (games/thornwick).
//
// The game runs in lockstep (MULTIPLAYER.md): every browser runs the same
// simulation. The relay does not run the game. It keeps the rooms, sends a
// turn of player commands every 100 ms to every player of a room, and checks
// that their state hashes agree. When they do not, or when a player comes back
// after a reload, it passes a snapshot of the state from one player to the
// others. Rooms live in memory: one small machine is enough, and it can stop
// when no one plays.
package main

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"
)

const (
	maxRooms    = 300
	maxMsgBytes = 16 * 1024
	sendQueue   = 256
	// A client may send this many messages a second; more closes it.
	msgsPerSec = 60
)

// Server holds all rooms.
type Server struct {
	mu      sync.Mutex
	rooms   map[string]*Room
	origins []string
	// The times of the sweep and of a snapshot transfer, and the youngest
	// game that a rejoin gets a snapshot of; the tests make them short.
	sweepEvery, lostGrace, xferTimeout time.Duration
	snapMinTurn                        int
}

// Client is one browser connection.
type Client struct {
	conn  *websocket.Conn
	out   chan []byte
	room  *Room
	seat  int
	once  sync.Once
	close func()
}

func (c *Client) send(b []byte) {
	select {
	case c.out <- b:
	default:
		// A client that cannot keep up is closed; it can rejoin.
		c.once.Do(c.close)
	}
}

func (c *Client) sendJSON(v any) {
	b, err := json.Marshal(v)
	if err == nil {
		c.send(b)
	}
}

func (c *Client) err(msg string) {
	c.sendJSON(map[string]any{"t": "err", "msg": msg})
}

func newServer(opts ...func(*Server)) *Server {
	s := &Server{rooms: map[string]*Room{}, sweepEvery: sweepEvery, lostGrace: lostGrace,
		xferTimeout: xferTimeout, snapMinTurn: snapMinTurn}
	for _, o := range opts {
		o(s)
	}
	for _, o := range strings.Split(os.Getenv("ALLOWED_ORIGINS"), ",") {
		if o = strings.TrimSpace(o); o != "" {
			s.origins = append(s.origins, o)
		}
	}
	go s.sweep()
	return s
}

// sweep removes rooms that no one uses any more.
func (s *Server) sweep() {
	for range time.Tick(s.sweepEvery) {
		s.mu.Lock()
		rooms := make([]*Room, 0, len(s.rooms))
		for _, r := range s.rooms {
			rooms = append(rooms, r)
		}
		s.mu.Unlock()
		for _, r := range rooms {
			r.mu.Lock()
			r.resignLost(s.lostGrace)
			gone := (!r.empty.IsZero() && time.Since(r.empty) > emptyRoomTTL) ||
				(!r.Started && time.Since(r.created) > lobbyRoomTTL)
			r.mu.Unlock()
			if gone {
				s.drop(r)
			}
		}
	}
}

func (s *Server) drop(r *Room) {
	s.mu.Lock()
	if s.rooms[r.Code] == r {
		delete(s.rooms, r.Code)
		close(r.stop)
	}
	s.mu.Unlock()
}

func (s *Server) newRoom(pub bool, diff int) *Room {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.rooms) >= maxRooms {
		return nil
	}
	code := randCode()
	for s.rooms[code] != nil {
		code = randCode()
	}
	r := &Room{srv: s, Code: code, Public: pub, Diff: diff, created: time.Now(), stop: make(chan struct{})}
	s.rooms[code] = r
	return r
}

func (s *Server) room(code string) *Room {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.rooms[strings.ToUpper(strings.TrimSpace(code))]
}

// publicRooms lists the open rooms that wait for players.
func (s *Server) publicRooms() []map[string]any {
	s.mu.Lock()
	rooms := make([]*Room, 0, len(s.rooms))
	for _, r := range s.rooms {
		rooms = append(rooms, r)
	}
	s.mu.Unlock()
	out := []map[string]any{}
	for _, r := range rooms {
		r.mu.Lock()
		if r.Public && !r.Started && len(r.Seats) < MaxSeats && r.connected() > 0 {
			out = append(out, map[string]any{
				"code": r.Code,
				"host": r.Seats[r.Host].Name,
				"n":    len(r.Seats),
				"max":  MaxSeats,
				"diff": r.Diff,
			})
		}
		r.mu.Unlock()
		if len(out) >= 50 {
			break
		}
	}
	return out
}

// msg is any message from a client.
type msg struct {
	T     string          `json:"t"`
	Name  string          `json:"name"`
	Code  string          `json:"code"`
	Token string          `json:"token"`
	Pub   bool            `json:"pub"`
	Diff  int             `json:"diff"`
	C     json.RawMessage `json:"c"`
	N     int             `json:"n"`
	H     uint32          `json:"h"`
	// A rejoin from a screen that has no state of the game: it wants a
	// snapshot.
	Fresh bool `json:"fresh"`
	// A chunk of a snapshot.
	I  int    `json:"i"`
	Of int    `json:"of"`
	D  string `json:"d"`
}

func (s *Server) handle(c *Client, m msg) {
	switch m.T {
	case "list":
		c.sendJSON(map[string]any{"t": "rooms", "rooms": s.publicRooms()})
	case "create":
		if c.room != nil {
			return
		}
		diff := m.Diff
		if diff < 0 || diff > 4 {
			diff = 2
		}
		r := s.newRoom(m.Pub, diff)
		if r == nil {
			c.err("The relay is full. Try again later.")
			return
		}
		r.mu.Lock()
		r.Seats = []*Seat{{Name: cleanName(m.Name), Token: randToken(), Conn: c}}
		c.room, c.seat = r, 0
		r.broadcastRoom()
		r.mu.Unlock()
	case "join":
		if c.room != nil {
			return
		}
		r := s.room(m.Code)
		if r == nil {
			c.err("No room with that code.")
			return
		}
		r.mu.Lock()
		defer r.mu.Unlock()
		if r.Started {
			c.err("That game has started.")
			return
		}
		if len(r.Seats) >= MaxSeats {
			c.err("That room is full.")
			return
		}
		r.Seats = append(r.Seats, &Seat{Name: cleanName(m.Name), Token: randToken(), Conn: c})
		c.room, c.seat = r, len(r.Seats)-1
		r.empty = time.Time{}
		r.broadcastRoom()
	case "rejoin":
		if c.room != nil {
			return
		}
		r := s.room(m.Code)
		if r == nil {
			c.err("That game is over.")
			return
		}
		r.mu.Lock()
		defer r.mu.Unlock()
		seat := -1
		for i, st := range r.Seats {
			if m.Token != "" && st.Token == m.Token && !st.Left {
				seat = i
			}
		}
		if seat < 0 {
			c.err("That seat is not yours.")
			return
		}
		// An old connection of the seat is closed; its leave() then finds
		// the seat taken by the new one and does nothing.
		if old := r.Seats[seat].Conn; old != nil {
			old.once.Do(old.close)
		}
		// The old connection was to send a snapshot: it will not.
		if r.xfer != nil && r.xfer.From == seat {
			r.failXfer()
		}
		r.Seats[seat].Conn = c
		r.Seats[seat].lostAt = time.Time{}
		c.room, c.seat = r, seat
		r.empty = time.Time{}
		if r.Started {
			st := r.startMsg(seat)
			st["log"] = r.log
			st["turn"] = r.turn
			// A screen with no state of the game loads a snapshot of another
			// peer when the game is old enough; else it runs the turns.
			if m.Fresh && r.turn >= s.snapMinTurn {
				if x := r.xfer; x != nil && !x.Repair && x.Got == 0 && x.From != seat {
					x.To[seat] = true
					st["snap"] = x.N
				} else if x == nil {
					if from := r.donor(map[int]bool{seat: true}); from >= 0 {
						st["snap"] = r.askSnap(from, map[int]bool{seat: true}, false)
					}
				}
			}
			c.sendJSON(st)
			r.broadcast(map[string]any{"t": "back", "seat": seat})
		}
		r.broadcastRoom()
	case "diff", "pub":
		r := c.room
		if r == nil {
			return
		}
		r.mu.Lock()
		if c.seat == r.Host && !r.Started {
			if m.T == "diff" && m.Diff >= 0 && m.Diff <= 4 {
				r.Diff = m.Diff
			}
			if m.T == "pub" {
				r.Public = m.Pub
			}
			r.broadcastRoom()
		}
		r.mu.Unlock()
	case "start":
		r := c.room
		if r == nil {
			return
		}
		r.mu.Lock()
		if c.seat == r.Host && !r.Started && len(r.Seats) < 2 {
			c.err("At least two players are needed.")
		} else if c.seat == r.Host && !r.Started {
			// Seats whose player went away before the start are dropped.
			kept, host := []*Seat{}, 0
			for i, st := range r.Seats {
				if st.Conn != nil {
					if i == r.Host {
						host = len(kept)
					}
					kept = append(kept, st)
				}
			}
			if len(kept) >= 2 {
				for i, st := range kept {
					st.Conn.seat = i
				}
				r.Seats, r.Host = kept, host
				r.start()
				r.broadcastRoom()
			} else {
				c.err("At least two players are needed.")
			}
		}
		r.mu.Unlock()
	case "cmd":
		if r := c.room; r != nil {
			r.mu.Lock()
			if e := r.addCmd(c.seat, m.C); e != "" {
				c.err(e)
			}
			r.mu.Unlock()
		}
	case "hash":
		if r := c.room; r != nil {
			r.mu.Lock()
			r.addHash(c.seat, m.N, m.H)
			r.mu.Unlock()
		}
	case "snap":
		if r := c.room; r != nil {
			r.mu.Lock()
			r.snapPart(c.seat, m.N, m.I, m.Of, m.D)
			r.mu.Unlock()
		}
	case "snapno":
		// The asked peer cannot send the snapshot.
		if r := c.room; r != nil {
			r.mu.Lock()
			if r.xfer != nil && r.xfer.From == c.seat && r.xfer.N == m.N {
				r.failXfer()
			}
			r.mu.Unlock()
		}
	case "leave":
		s.leave(c, true)
	case "ping":
		c.sendJSON(map[string]any{"t": "pong", "n": m.N})
	}
}

// leave takes a client out of its room. Gone on purpose: the seat is free
// before the start and closed after it. Lost: the seat waits for a rejoin.
func (s *Server) leave(c *Client, purpose bool) {
	r := c.room
	if r == nil {
		return
	}
	c.room = nil
	r.mu.Lock()
	if c.seat >= len(r.Seats) || r.Seats[c.seat].Conn != c {
		r.mu.Unlock()
		return
	}
	// Before the start the seat is free again, also after a lost connection:
	// there is no game to take back, and the player can join again.
	if !r.Started {
		r.Seats = append(r.Seats[:c.seat], r.Seats[c.seat+1:]...)
		for i, st := range r.Seats {
			if st.Conn != nil {
				st.Conn.seat = i
			}
		}
		if r.Host >= len(r.Seats) || r.Host == c.seat {
			r.Host = 0
		}
	} else {
		// A started game: a player who leaves on purpose gives up, and the
		// realm falls in the next turn on every peer. A lost connection keeps
		// the seat for lostGrace.
		r.Seats[c.seat].Conn = nil
		// The peer that sends a snapshot is gone: the transfer fails.
		if r.xfer != nil && r.xfer.From == c.seat {
			r.failXfer()
		}
		if purpose {
			r.resign(c.seat)
		} else if !r.Seats[c.seat].Left {
			r.Seats[c.seat].lostAt = time.Now()
			r.broadcast(map[string]any{"t": "left", "seat": c.seat, "lost": true})
		}
	}
	empty := r.connected() == 0
	if empty {
		r.empty = time.Now()
	} else {
		if r.Host < len(r.Seats) && r.Seats[r.Host].Conn == nil {
			for i, st := range r.Seats {
				if st.Conn != nil {
					r.Host = i
					break
				}
			}
		}
		r.broadcastRoom()
	}
	noSeats := len(r.Seats) == 0
	r.mu.Unlock()
	if noSeats {
		s.drop(r)
	}
}

func (s *Server) ws(w http.ResponseWriter, req *http.Request) {
	opts := &websocket.AcceptOptions{}
	if len(s.origins) > 0 {
		opts.OriginPatterns = s.origins
	} else {
		opts.InsecureSkipVerify = true
	}
	conn, err := websocket.Accept(w, req, opts)
	if err != nil {
		return
	}
	conn.SetReadLimit(maxMsgBytes)
	ctx, cancel := context.WithCancel(req.Context())
	c := &Client{conn: conn, out: make(chan []byte, sendQueue)}
	c.close = func() { cancel() }
	go func() {
		for {
			select {
			case <-ctx.Done():
				return
			case b := <-c.out:
				wctx, wc := context.WithTimeout(ctx, 10*time.Second)
				err := conn.Write(wctx, websocket.MessageText, b)
				wc()
				if err != nil {
					cancel()
					return
				}
			}
		}
	}()
	defer func() {
		cancel()
		s.leave(c, false)
		conn.CloseNow()
	}()
	win, n := time.Now(), 0
	for {
		_, b, err := conn.Read(ctx)
		if err != nil {
			return
		}
		if n++; time.Since(win) > time.Second {
			win, n = time.Now(), 1
		}
		if n > msgsPerSec {
			conn.Close(websocket.StatusPolicyViolation, "too many messages")
			return
		}
		var m msg
		if json.Unmarshal(b, &m) != nil {
			continue
		}
		s.handle(c, m)
	}
}

func newServerMux(opts ...func(*Server)) *http.ServeMux {
	s := newServer(opts...)
	mux := http.NewServeMux()
	mux.HandleFunc("/ws", s.ws)
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("ok"))
	})
	return mux
}

func main() {
	addr := ":" + envOr("PORT", "8080")
	log.Printf("thornwick relay on %s", addr)
	srv := &http.Server{Addr: addr, Handler: newServerMux(), ReadHeaderTimeout: 10 * time.Second}
	log.Fatal(srv.ListenAndServe())
}

func envOr(k, d string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return d
}
