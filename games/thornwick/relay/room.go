package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"math/big"
	"strings"
	"sync"
	"time"
	"unicode"
)

// The owner ids of the human seats, in seat order (MULTIPLAYER.md): the first
// human is 0, more humans are 10, 11, 12. The AI lords are 1 to 8.
var seatIDs = [MaxSeats]int{0, 10, 11, 12}

const (
	// MaxSeats is the most humans in one room.
	MaxSeats = 4
	// TicksPerTurn is the number of simulation ticks (30 a second) in one
	// turn. The relay sends one turn every TurnMs milliseconds.
	TicksPerTurn = 3
	TurnMs       = 100
	// A command is a small JSON object; a turn can hold many.
	maxCmdBytes     = 8192
	maxCmdsPerTurn  = 8
	maxNameRunes    = 24
	codeLetters     = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	codeLen         = 6
	emptyRoomTTL    = 90 * time.Second
	lobbyRoomTTL    = 30 * time.Minute
	maxGameDuration = 4 * time.Hour
	hashKeep        = 8
)

// The snapshot transfer (MULTIPLAYER.md, snapshot step): one peer sends the
// whole state, packed, in chunks; the relay passes them on and keeps none.
const (
	// snapChunk is the most characters of one chunk (the read limit is
	// maxMsgBytes for each message).
	snapChunk     = 14000
	maxSnapChunks = 450
	// maxRepairs is how often one game may be put back in step.
	maxRepairs = 3
)

const (
	// xferTimeout ends a transfer that does not finish.
	xferTimeout = 60 * time.Second
	// snapMinTurn: a rejoin to a younger game runs the turns again instead.
	snapMinTurn = 50
)

// Xfer is a snapshot transfer of a room: the state after the last tick of
// turn N-1, from seat From to the seats in To.
type Xfer struct {
	N       int
	From    int
	To      map[int]bool
	Got     int // the chunks passed on so far
	Of      int
	Repair  bool
	tries   int // the other peers asked after the first failed
	started time.Time
}

const (
	// sweepEvery is how often the relay looks for rooms and seats to close.
	sweepEvery = 15 * time.Second
	// lostGrace is how long a seat of a started game waits for its player to
	// come back. Then the player resigns: a closed tab cannot come back.
	lostGrace = 3 * time.Minute
)

// Cmd is one player command in a turn: the owner id the relay gave the
// sender, and the command as the client sent it.
type Cmd struct {
	O int             `json:"o"`
	C json.RawMessage `json:"c"`
}

// Turn is the list of commands that every peer runs at the first tick of
// turn N (tick N*TicksPerTurn+1).
type Turn struct {
	N int   `json:"n"`
	C []Cmd `json:"c"`
}

// Seat is one human place in a room.
type Seat struct {
	Name  string
	Token string // the secret to take the seat back after a lost connection
	Conn  *Client
	Left  bool // gone for good: left on purpose, or lost for too long
	sent  int  // commands in the current turn
	// lostAt is when a started game lost the connection of this seat.
	lostAt time.Time
}

// Room is a game of up to MaxSeats humans.
type Room struct {
	mu      sync.Mutex
	srv     *Server
	Code    string
	Public  bool
	Diff    int
	Seats   []*Seat
	Host    int // seat of the host
	Started bool
	Seed    int64
	IDs     []int
	turn    int
	buf     []Cmd
	log     []Turn
	hashes  map[int]map[int]uint32 // tick -> seat -> hash
	desync  bool
	// The snapshot transfer under way, the repairs so far, and the tick up
	// to which hashes are from before the last repair.
	xfer      *Xfer
	repairs   int
	hashFloor int
	// The seats that wait for the next transfer (they came back during one,
	// or lost their connection in one), and a repair that waits for the
	// transfer under way to end.
	want       map[int]bool
	wantRepair int
	created    time.Time
	empty      time.Time // when the last connection went, zero while someone is here
	stop       chan struct{}
}

func randCode() string {
	b := make([]byte, codeLen)
	for i := range b {
		n, _ := rand.Int(rand.Reader, big.NewInt(int64(len(codeLetters))))
		b[i] = codeLetters[n.Int64()]
	}
	return string(b)
}

func randToken() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// cleanName keeps letters, digits, spaces and a few marks of a name.
func cleanName(s string) string {
	out := []rune{}
	for _, r := range strings.TrimSpace(s) {
		if !unicode.IsLetter(r) && !unicode.IsDigit(r) && !strings.ContainsRune(" -_.'", r) {
			continue
		}
		out = append(out, r)
		if len(out) >= maxNameRunes {
			break
		}
	}
	if len(out) == 0 {
		return "Lord"
	}
	return string(out)
}

// players is the seat list as the lobby shows it.
func (r *Room) players() []map[string]any {
	out := []map[string]any{}
	for i, s := range r.Seats {
		out = append(out, map[string]any{
			"seat": i,
			"name": s.Name,
			"on":   s.Conn != nil,
			"left": s.Left,
			"host": i == r.Host,
		})
	}
	return out
}

// roomMsg tells one seat the state of the room.
func (r *Room) roomMsg(seat int) map[string]any {
	return map[string]any{
		"t":       "room",
		"code":    r.Code,
		"pub":     r.Public,
		"diff":    r.Diff,
		"seat":    seat,
		"host":    seat == r.Host,
		"token":   r.Seats[seat].Token,
		"started": r.Started,
		"players": r.players(),
	}
}

// broadcastRoom sends the room state to every connected seat. Call with mu held.
func (r *Room) broadcastRoom() {
	for i, s := range r.Seats {
		if s.Conn != nil {
			s.Conn.sendJSON(r.roomMsg(i))
		}
	}
}

func (r *Room) broadcast(v any) {
	b, err := json.Marshal(v)
	if err != nil {
		return
	}
	for _, s := range r.Seats {
		if s.Conn != nil {
			s.Conn.send(b)
		}
	}
}

func (r *Room) connected() int {
	n := 0
	for _, s := range r.Seats {
		if s.Conn != nil {
			n++
		}
	}
	return n
}

// startMsg is what a peer needs to build the same game.
func (r *Room) startMsg(seat int) map[string]any {
	return map[string]any{
		"t":      "start",
		"code":   r.Code,
		"seed":   r.Seed,
		"ids":    r.IDs,
		"diff":   r.Diff,
		"seat":   seat,
		"me":     r.IDs[seat],
		"k":      TicksPerTurn,
		"turnMs": TurnMs,
		"names":  r.names(),
	}
}

func (r *Room) names() []string {
	out := []string{}
	for _, s := range r.Seats {
		out = append(out, s.Name)
	}
	return out
}

// start begins the game: a seed, the owner ids and the turn clock.
func (r *Room) start() {
	n, _ := rand.Int(rand.Reader, big.NewInt(1e9))
	r.Seed = n.Int64()
	r.IDs = make([]int, len(r.Seats))
	for i := range r.Seats {
		r.IDs[i] = seatIDs[i]
	}
	r.Started = true
	r.hashes = map[int]map[int]uint32{}
	r.want = map[int]bool{}
	for i, s := range r.Seats {
		if s.Conn != nil {
			s.Conn.sendJSON(r.startMsg(i))
		}
	}
	go r.clock()
}

// clock sends one turn every TurnMs, after a short wait for the peers to
// build the world.
func (r *Room) clock() {
	select {
	case <-time.After(1500 * time.Millisecond):
	case <-r.stop:
		return
	}
	t := time.NewTicker(TurnMs * time.Millisecond)
	defer t.Stop()
	for {
		select {
		case <-r.stop:
			return
		case <-t.C:
			r.mu.Lock()
			if time.Since(r.created) > maxGameDuration {
				r.broadcast(map[string]any{"t": "err", "msg": "The game has run for too long and ends here."})
				r.mu.Unlock()
				r.srv.drop(r)
				return
			}
			if r.xfer != nil && time.Since(r.xfer.started) > r.srv.xferTimeout {
				r.failXfer()
			}
			tu := Turn{N: r.turn, C: r.buf}
			if tu.C == nil {
				tu.C = []Cmd{}
			}
			r.buf = nil
			r.turn++
			for _, s := range r.Seats {
				s.sent = 0
			}
			// The log keeps only the turns with commands: a rejoin replays
			// them, and the turns between are empty.
			if len(tu.C) > 0 {
				r.log = append(r.log, tu)
			}
			r.broadcast(map[string]any{"t": "turn", "n": tu.N, "c": tu.C})
			r.mu.Unlock()
		}
	}
}

// addCmd puts a command of a seat into the next turn. It returns a message
// for the sender when it drops the command.
func (r *Room) addCmd(seat int, c json.RawMessage) string {
	if !r.Started || r.Seats[seat].Left {
		return ""
	}
	if len(c) > maxCmdBytes || !json.Valid(c) {
		return "That order is too large, and the game did not take it."
	}
	s := r.Seats[seat]
	if s.sent >= maxCmdsPerTurn {
		return "Too many orders at once: the game did not take the last one."
	}
	s.sent++
	r.buf = append(r.buf, Cmd{O: r.IDs[seat], C: c})
	return ""
}

// resign gives up the realm of a seat in the next turn, on every peer. Call
// with mu held, in a started game.
func (r *Room) resign(seat int) {
	st := r.Seats[seat]
	if st.Left {
		return
	}
	st.Left = true
	delete(r.want, seat)
	r.buf = append(r.buf, Cmd{O: r.IDs[seat], C: json.RawMessage(`{"k":"resign"}`)})
	r.broadcast(map[string]any{"t": "left", "seat": seat, "lost": false})
}

// resignLost resigns the seats that have had no connection for grace.
// Call with mu held.
func (r *Room) resignLost(grace time.Duration) {
	if !r.Started {
		return
	}
	for i, st := range r.Seats {
		if st.Conn == nil && !st.Left && !st.lostAt.IsZero() && time.Since(st.lostAt) > grace {
			r.resign(i)
		}
	}
}

// addHash compares the state hash of each peer at a tick. Peers that differ
// are out of step: all are told.
func (r *Room) addHash(seat, tick int, h uint32) {
	if !r.Started || r.desync || tick <= r.hashFloor {
		return
	}
	m := r.hashes[tick]
	if m == nil {
		m = map[int]uint32{}
		r.hashes[tick] = m
		for k := range r.hashes {
			if k < tick-hashKeep*150 {
				delete(r.hashes, k)
			}
		}
	}
	m[seat] = h
	for _, v := range m {
		if v != h {
			r.desync = true
			r.repair(tick)
			return
		}
	}
}

// repair puts a game that is out of step back in step: the first connected
// seat sends its state, and every other peer loads it. During another
// transfer the repair waits for its end. Without a peer to send, or after
// maxRepairs, the game stays out of step. Call with mu held.
func (r *Room) repair(tick int) {
	if r.xfer != nil {
		r.wantRepair = tick
		return
	}
	from := r.donor(nil)
	if r.repairs >= maxRepairs || from < 0 {
		r.broadcast(map[string]any{"t": "desync", "n": tick})
		return
	}
	to := map[int]bool{}
	for i, s := range r.Seats {
		if i != from && s.Conn != nil && !s.Left {
			to[i] = true
			delete(r.want, i)
		}
	}
	if len(to) == 0 {
		r.broadcast(map[string]any{"t": "desync", "n": tick})
		return
	}
	r.repairs++
	n := r.askSnap(from, to, true)
	r.broadcast(map[string]any{"t": "desync", "n": tick, "snap": n, "from": from})
}

// donor is the first connected seat that is in the game and not in skip, or
// -1. Call with mu held.
func (r *Room) donor(skip map[int]bool) int {
	for i, s := range r.Seats {
		if s.Conn != nil && !s.Left && !skip[i] {
			return i
		}
	}
	return -1
}

// askSnap starts a transfer from seat from to the seats in to. The
// snapshot is of the state before turn r.turn+1: no peer has that turn yet,
// so none has run past it. It returns the turn. The caller tells the
// seats in to. Call with mu held.
func (r *Room) askSnap(from int, to map[int]bool, repair bool) int {
	n := r.turn + 1
	r.xfer = &Xfer{N: n, From: from, To: to, Repair: repair, started: time.Now()}
	r.Seats[from].Conn.sendJSON(map[string]any{"t": "snapreq", "n": n})
	return n
}

// snapPart passes a chunk of the snapshot from seat to the waiting seats.
// A chunk out of order ends the transfer. Call with mu held.
func (r *Room) snapPart(seat, n, i, of int, d string) {
	x := r.xfer
	if x == nil || seat != x.From || n != x.N {
		return
	}
	if i != x.Got || of < 1 || of > maxSnapChunks || (x.Of != 0 && of != x.Of) ||
		len(d) > snapChunk {
		r.failXfer()
		return
	}
	x.Of = of
	x.Got++
	b, _ := json.Marshal(map[string]any{"t": "snap", "n": n, "i": i, "of": of, "d": d})
	for k := range x.To {
		if k < len(r.Seats) && r.Seats[k].Conn != nil {
			r.Seats[k].Conn.send(b)
		}
	}
	if x.Got == x.Of {
		r.xfer = nil
		if x.Repair {
			// The hashes of before the repair no longer count.
			r.desync = false
			r.hashFloor = x.N * TicksPerTurn
			r.hashes = map[int]map[int]uint32{}
			r.broadcast(map[string]any{"t": "synced", "n": x.N})
		}
		r.afterXfer()
	}
}

// failXfer ends a transfer that cannot finish. It asks one other peer once;
// then the waiting seats run the turns instead (a rejoin), or stay out of
// step (a repair). All seats are told, so that none waits for the repair.
// Call with mu held.
func (r *Room) failXfer() {
	x := r.xfer
	if x == nil {
		return
	}
	r.xfer = nil
	if x.tries == 0 {
		skip := map[int]bool{x.From: true}
		to := map[int]bool{}
		for k := range x.To {
			skip[k] = true
			if k < len(r.Seats) && r.Seats[k].Conn != nil {
				to[k] = true
			}
		}
		if from := r.donor(skip); from >= 0 && len(to) > 0 {
			n := r.askSnap(from, to, x.Repair)
			r.xfer.tries = 1
			for k := range to {
				r.Seats[k].Conn.sendJSON(map[string]any{"t": "snapwait", "n": n})
			}
			return
		}
	}
	r.broadcast(map[string]any{"t": "snapfail", "n": x.N})
	if x.Repair {
		// Check again: the next difference starts a new repair, up to
		// maxRepairs.
		r.desync = false
		r.hashes = map[int]map[int]uint32{}
	}
	r.afterXfer()
}

// afterXfer starts what waited for the transfer that ended: a repair, or the
// snapshot for seats that need one. Call with mu held.
func (r *Room) afterXfer() {
	if r.xfer != nil {
		return
	}
	if t := r.wantRepair; t > 0 {
		r.wantRepair = 0
		r.repair(t)
		return
	}
	to := map[int]bool{}
	for k := range r.want {
		if k < len(r.Seats) && r.Seats[k].Conn != nil && !r.Seats[k].Left {
			to[k] = true
			delete(r.want, k)
		}
	}
	if len(to) == 0 {
		return
	}
	if from := r.donor(to); from >= 0 {
		n := r.askSnap(from, to, false)
		for k := range to {
			r.Seats[k].Conn.sendJSON(map[string]any{"t": "snapwait", "n": n})
		}
	} else {
		for k := range to {
			// -1: the snapshot that this seat waits for, whatever its turn.
			r.Seats[k].Conn.sendJSON(map[string]any{"t": "snapfail", "n": -1})
		}
	}
}

// dropTarget takes a seat whose connection went out of the transfer; it
// needs a snapshot when it comes back. Call with mu held.
func (r *Room) dropTarget(seat int) {
	if x := r.xfer; x != nil && x.To[seat] {
		delete(x.To, seat)
		r.want[seat] = true
	}
}

// rejoinSnap decides whether a seat that comes back loads a snapshot. It
// returns the turn of the snapshot, -2 when the seat must wait for the next
// transfer (snapwait), or -1 for none: the seat runs the turns of the log.
// A fresh screen has no state of the game; after a repair, the turns of the
// log alone no longer give the state of the room. Call with mu held.
func (r *Room) rejoinSnap(seat int, fresh bool) int {
	need := r.want[seat] || (fresh && (r.turn >= r.srv.snapMinTurn || r.repairs > 0))
	if !need {
		return -1
	}
	x := r.xfer
	switch {
	case x != nil && x.Got == 0 && x.From != seat:
		x.To[seat] = true
		delete(r.want, seat)
		return x.N
	case x != nil:
		r.want[seat] = true
		return -2
	}
	from := r.donor(map[int]bool{seat: true})
	if from < 0 {
		delete(r.want, seat)
		return -1
	}
	delete(r.want, seat)
	return r.askSnap(from, map[int]bool{seat: true}, false)
}
