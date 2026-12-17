package main

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

type tc struct {
	t    *testing.T
	conn *websocket.Conn
	ctx  context.Context
}

func dial(t *testing.T, url string) *tc {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	t.Cleanup(cancel)
	c, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(url, "http")+"/ws", nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.CloseNow() })
	return &tc{t, c, ctx}
}

func (c *tc) send(v any) {
	b, _ := json.Marshal(v)
	if err := c.conn.Write(c.ctx, websocket.MessageText, b); err != nil {
		c.t.Fatal(err)
	}
}

// next reads messages until one of type typ comes.
func (c *tc) next(typ string) map[string]any {
	for {
		_, b, err := c.conn.Read(c.ctx)
		if err != nil {
			c.t.Fatalf("waiting for %s: %v", typ, err)
		}
		var m map[string]any
		_ = json.Unmarshal(b, &m)
		if m["t"] == typ {
			return m
		}
	}
}

func TestRoomGame(t *testing.T) {
	srv := httptest.NewServer(newServerMux())
	defer srv.Close()
	a, b := dial(t, srv.URL), dial(t, srv.URL)

	a.send(map[string]any{"t": "create", "name": "Ann", "pub": true, "diff": 3})
	ra := a.next("room")
	code := ra["code"].(string)
	if len(code) != codeLen || ra["host"] != true {
		t.Fatalf("bad room: %v", ra)
	}
	b.send(map[string]any{"t": "list"})
	rooms := b.next("rooms")["rooms"].([]any)
	if len(rooms) != 1 || rooms[0].(map[string]any)["code"] != code {
		t.Fatalf("public room not listed: %v", rooms)
	}
	b.send(map[string]any{"t": "join", "code": strings.ToLower(code), "name": "Bo"})
	rb := b.next("room")
	if rb["seat"].(float64) != 1 || len(rb["players"].([]any)) != 2 {
		t.Fatalf("bad join: %v", rb)
	}
	// Only the host can start.
	b.send(map[string]any{"t": "start"})
	a.send(map[string]any{"t": "start"})
	sa, sb := a.next("start"), b.next("start")
	if sa["seed"] != sb["seed"] || sa["me"].(float64) != 0 || sb["me"].(float64) != 10 {
		t.Fatalf("bad start: %v %v", sa, sb)
	}
	if sa["diff"].(float64) != 3 {
		t.Fatalf("diff lost: %v", sa)
	}
	// Commands come back in a turn, with the owner id the relay gave.
	b.send(map[string]any{"t": "cmd", "c": map[string]any{"k": "cry", "a": map[string]any{}}})
	var got []any
	for got == nil {
		tu := a.next("turn")
		if c := tu["c"].([]any); len(c) > 0 {
			got = c
		}
	}
	cmd := got[0].(map[string]any)
	if cmd["o"].(float64) != 10 || cmd["c"].(map[string]any)["k"] != "cry" {
		t.Fatalf("bad command: %v", cmd)
	}
	// Equal hashes are fine, a different one is a desync.
	a.send(map[string]any{"t": "hash", "n": 150, "h": 7})
	b.send(map[string]any{"t": "hash", "n": 150, "h": 7})
	a.send(map[string]any{"t": "hash", "n": 300, "h": 7})
	b.send(map[string]any{"t": "hash", "n": 300, "h": 8})
	if d := a.next("desync"); d["n"].(float64) != 300 {
		t.Fatalf("bad desync: %v", d)
	}
	// A lost player takes the seat back with the token and gets the log.
	tok := rb["token"].(string)
	b.conn.CloseNow()
	if l := a.next("left"); l["seat"].(float64) != 1 {
		t.Fatalf("bad left: %v", l)
	}
	c := dial(t, srv.URL)
	c.send(map[string]any{"t": "rejoin", "code": code, "token": "wrong"})
	c.next("err")
	c.send(map[string]any{"t": "rejoin", "code": code, "token": tok})
	st := c.next("start")
	if st["me"].(float64) != 10 || len(st["log"].([]any)) == 0 || st["turn"].(float64) < 1 {
		t.Fatalf("bad rejoin: %v", st["me"])
	}
	// The log holds only turns with commands.
	for _, tu := range st["log"].([]any) {
		if len(tu.(map[string]any)["c"].([]any)) == 0 {
			t.Fatalf("empty turn in the log: %v", tu)
		}
	}
	a.next("back")
	// A player who leaves on purpose resigns, in the next turn.
	c.send(map[string]any{"t": "leave"})
	for {
		tu := a.next("turn")
		if cs := tu["c"].([]any); len(cs) > 0 {
			cmd := cs[0].(map[string]any)
			if cmd["o"].(float64) != 10 || cmd["c"].(map[string]any)["k"] != "resign" {
				t.Fatalf("bad resign: %v", cmd)
			}
			break
		}
	}
}

// A player who goes before the start frees the seat; the host can still start.
func TestLobbyLeave(t *testing.T) {
	srv := httptest.NewServer(newServerMux())
	defer srv.Close()
	h, x, y := dial(t, srv.URL), dial(t, srv.URL), dial(t, srv.URL)
	h.send(map[string]any{"t": "create", "name": "<b>Host</b>", "pub": false})
	r := h.next("room")
	if n := r["players"].([]any)[0].(map[string]any)["name"]; n != "bHostb" {
		t.Fatalf("name not cleaned: %q", n)
	}
	code := r["code"].(string)
	x.send(map[string]any{"t": "join", "code": code, "name": "X"})
	h.next("room")
	y.send(map[string]any{"t": "join", "code": code, "name": "Y"})
	h.next("room")
	x.conn.CloseNow()
	if r = h.next("room"); len(r["players"].([]any)) != 2 {
		t.Fatalf("lost seat kept: %v", r)
	}
	y.send(map[string]any{"t": "leave"})
	h.next("room")
	h.send(map[string]any{"t": "start"})
	h.next("err")
	z := dial(t, srv.URL)
	z.send(map[string]any{"t": "join", "code": code, "name": "Z"})
	if rz := z.next("room"); rz["seat"].(float64) != 1 {
		t.Fatalf("bad seat: %v", rz)
	}
	h.send(map[string]any{"t": "start"})
	if sh, sz := h.next("start"), z.next("start"); sh["me"].(float64) != 0 || sz["me"].(float64) != 10 {
		t.Fatalf("bad start: %v %v", sh, sz)
	}
}

func TestJoinRules(t *testing.T) {
	srv := httptest.NewServer(newServerMux())
	defer srv.Close()
	h := dial(t, srv.URL)
	h.send(map[string]any{"t": "create", "name": "\x01Host\x02", "pub": false})
	r := h.next("room")
	code := r["code"].(string)
	if n := r["players"].([]any)[0].(map[string]any)["name"]; n != "Host" {
		t.Fatalf("name not cleaned: %q", n)
	}
	// A private room is not listed.
	h.send(map[string]any{"t": "list"})
	if rooms := h.next("rooms")["rooms"].([]any); len(rooms) != 0 {
		t.Fatalf("private room listed: %v", rooms)
	}
	// One player cannot start.
	h.send(map[string]any{"t": "start"})
	h.next("err")
	for i := 0; i < MaxSeats-1; i++ {
		p := dial(t, srv.URL)
		p.send(map[string]any{"t": "join", "code": code, "name": "P"})
		p.next("room")
	}
	late := dial(t, srv.URL)
	late.send(map[string]any{"t": "join", "code": code, "name": "Late"})
	if e := late.next("err"); !strings.Contains(e["msg"].(string), "full") {
		t.Fatalf("bad full: %v", e)
	}
	late.send(map[string]any{"t": "join", "code": "NOPE99", "name": "X"})
	late.next("err")
}

// A seat without a connection for too long resigns; a seat that comes back in
// time does not. A dropped command gets an answer.
func TestLostSeat(t *testing.T) {
	srv := httptest.NewServer(newServerMux(func(s *Server) {
		s.sweepEvery = 50 * time.Millisecond
		s.lostGrace = 400 * time.Millisecond
	}))
	defer srv.Close()
	a, b := dial(t, srv.URL), dial(t, srv.URL)
	a.send(map[string]any{"t": "create", "name": "A"})
	code := a.next("room")["code"].(string)
	b.send(map[string]any{"t": "join", "code": code, "name": "B"})
	tok := b.next("room")["token"].(string)
	a.send(map[string]any{"t": "start"})
	a.next("start")
	b.next("start")

	// Too large, and too many in one turn.
	b.send(map[string]any{"t": "cmd", "c": map[string]any{"k": "x", "a": strings.Repeat("y", maxCmdBytes)}})
	if e := b.next("err"); !strings.Contains(e["msg"].(string), "too large") {
		t.Fatalf("bad err: %v", e)
	}
	for i := 0; i <= maxCmdsPerTurn*3; i++ {
		b.send(map[string]any{"t": "cmd", "c": map[string]any{"k": "cry"}})
	}
	b.next("err")

	// Back in time: no resign.
	b.conn.CloseNow()
	a.next("left")
	c := dial(t, srv.URL)
	c.send(map[string]any{"t": "rejoin", "code": code, "token": tok})
	c.next("start")
	a.next("back")
	// Gone for too long: the seat resigns.
	c.conn.CloseNow()
	if l := a.next("left"); l["lost"] != true {
		t.Fatalf("bad left: %v", l)
	}
	if l := a.next("left"); l["lost"] != false || l["seat"].(float64) != 1 {
		t.Fatalf("no resign after the grace time: %v", l)
	}
	for {
		tu := a.next("turn")
		found := false
		for _, x := range tu["c"].([]any) {
			cm := x.(map[string]any)
			if cm["o"].(float64) == 10 && cm["c"].(map[string]any)["k"] == "resign" {
				found = true
			}
		}
		if found {
			break
		}
	}
	d := dial(t, srv.URL)
	d.send(map[string]any{"t": "rejoin", "code": code, "token": tok})
	d.next("err")
}

// startGame makes a room of n players and starts it.
func startGame(t *testing.T, url string, n int) ([]*tc, []map[string]any) {
	cs, rooms := []*tc{}, []map[string]any{}
	for i := 0; i < n; i++ {
		c := dial(t, url)
		if i == 0 {
			c.send(map[string]any{"t": "create", "name": "Ann"})
		} else {
			c.send(map[string]any{"t": "join", "code": rooms[0]["code"], "name": "P"})
		}
		cs = append(cs, c)
		rooms = append(rooms, c.next("room"))
	}
	cs[0].send(map[string]any{"t": "start"})
	for _, c := range cs {
		c.next("start")
	}
	return cs, rooms
}

func TestSnapRepair(t *testing.T) {
	srv := httptest.NewServer(newServerMux())
	defer srv.Close()
	cs, _ := startGame(t, srv.URL, 3)
	a, b, c := cs[0], cs[1], cs[2]
	// A desync: the first seat sends its state, the others load it.
	a.send(map[string]any{"t": "hash", "n": 150, "h": 1})
	b.send(map[string]any{"t": "hash", "n": 150, "h": 2})
	req := a.next("snapreq")
	n := req["n"].(float64)
	for _, x := range cs {
		d := x.next("desync")
		if d["snap"].(float64) != n || d["from"].(float64) != 0 {
			t.Fatalf("bad desync: %v", d)
		}
	}
	// Only the asked seat may send, and only in order.
	b.send(map[string]any{"t": "snap", "n": n, "i": 0, "of": 2, "d": "xx"})
	a.send(map[string]any{"t": "snap", "n": n, "i": 0, "of": 2, "d": "ab"})
	a.send(map[string]any{"t": "snap", "n": n, "i": 1, "of": 2, "d": "cd"})
	for _, x := range []*tc{b, c} {
		p0, p1 := x.next("snap"), x.next("snap")
		if p0["d"] != "ab" || p1["d"] != "cd" || p1["i"].(float64) != 1 || p1["n"].(float64) != n {
			t.Fatalf("bad chunks: %v %v", p0, p1)
		}
	}
	for _, x := range cs {
		if d := x.next("synced"); d["n"].(float64) != n {
			t.Fatalf("bad synced: %v", d)
		}
	}
	// Hashes of before the repair no longer count; new ones do.
	floor := int(n) * TicksPerTurn
	a.send(map[string]any{"t": "hash", "n": floor, "h": 5})
	b.send(map[string]any{"t": "hash", "n": floor, "h": 6})
	a.send(map[string]any{"t": "hash", "n": floor + 150, "h": 5})
	b.send(map[string]any{"t": "hash", "n": floor + 150, "h": 6})
	if d := c.next("desync"); d["n"].(float64) != float64(floor+150) || d["snap"] == nil {
		t.Fatalf("bad second desync: %v", d)
	}
	// A chunk out of order ends the transfer.
	n2 := a.next("snapreq")["n"].(float64)
	a.send(map[string]any{"t": "snap", "n": n2, "i": 1, "of": 2, "d": "zz"})
	if f := c.next("snapfail"); f["n"].(float64) != n2 {
		t.Fatalf("bad fail: %v", f)
	}
}

func TestSnapRepairLimit(t *testing.T) {
	srv := httptest.NewServer(newServerMux())
	defer srv.Close()
	cs, _ := startGame(t, srv.URL, 2)
	a, b := cs[0], cs[1]
	tick := 150
	for k := 0; k <= maxRepairs; k++ {
		a.send(map[string]any{"t": "hash", "n": tick, "h": 1})
		b.send(map[string]any{"t": "hash", "n": tick, "h": 2})
		d := b.next("desync")
		if k == maxRepairs {
			if d["snap"] != nil {
				t.Fatalf("repair %d after the limit: %v", k, d)
			}
			break
		}
		n := a.next("snapreq")["n"].(float64)
		a.send(map[string]any{"t": "snap", "n": n, "i": 0, "of": 1, "d": "s"})
		b.next("snap")
		tick = int(n)*TicksPerTurn + 150
	}
}

func TestSnapRejoin(t *testing.T) {
	srv := httptest.NewServer(newServerMux(func(s *Server) { s.snapMinTurn = 2 }))
	defer srv.Close()
	cs, rooms := startGame(t, srv.URL, 2)
	a, b := cs[0], cs[1]
	// Wait for a few turns.
	for {
		if a.next("turn")["n"].(float64) >= 3 {
			break
		}
	}
	b.conn.CloseNow()
	a.next("left")
	// A reload (fresh) gets a snapshot; the log comes too, for a fallback.
	b2 := dial(t, srv.URL)
	b2.send(map[string]any{"t": "rejoin", "code": rooms[1]["code"], "token": rooms[1]["token"], "fresh": true})
	st := b2.next("start")
	req := a.next("snapreq")
	if st["snap"] == nil || st["snap"] != req["n"] {
		t.Fatalf("no snapshot for a fresh rejoin: %v %v", st["snap"], req)
	}
	// The sender goes: the rejoin runs the turns instead.
	a.conn.CloseNow()
	if f := b2.next("snapfail"); f["n"] != req["n"] {
		t.Fatalf("bad fail: %v", f)
	}
	// A rejoin that keeps its state gets no snapshot.
	a2 := dial(t, srv.URL)
	a2.send(map[string]any{"t": "rejoin", "code": rooms[0]["code"], "token": rooms[0]["token"]})
	if st := a2.next("start"); st["snap"] != nil {
		t.Fatalf("snapshot for a kept state: %v", st["snap"])
	}
}

func TestSnapTimeout(t *testing.T) {
	srv := httptest.NewServer(newServerMux(func(s *Server) { s.xferTimeout = 300 * time.Millisecond }))
	defer srv.Close()
	cs, _ := startGame(t, srv.URL, 2)
	a, b := cs[0], cs[1]
	a.send(map[string]any{"t": "hash", "n": 150, "h": 1})
	b.send(map[string]any{"t": "hash", "n": 150, "h": 2})
	a.next("snapreq")
	b.next("snapfail")
}

// waitTurn reads turns until turn n has come.
func waitTurn(c *tc, n float64) {
	for c.next("turn")["n"].(float64) < n {
	}
}

func TestSnapRetry(t *testing.T) {
	srv := httptest.NewServer(newServerMux(func(s *Server) { s.snapMinTurn = 2 }))
	defer srv.Close()
	cs, rooms := startGame(t, srv.URL, 3)
	a, b, c := cs[0], cs[1], cs[2]
	waitTurn(a, 3)
	b.conn.CloseNow()
	a.next("left")
	b2 := dial(t, srv.URL)
	b2.send(map[string]any{"t": "rejoin", "code": rooms[1]["code"], "token": rooms[1]["token"], "fresh": true})
	n0 := b2.next("start")["snap"]
	a.next("snapreq")
	// The sender goes: the relay asks the next seat once.
	a.conn.CloseNow()
	n1 := c.next("snapreq")["n"]
	// The turn may be the same: no peer has it yet.
	if w := b2.next("snapwait"); w["n"] != n1 || n1.(float64) < n0.(float64) {
		t.Fatalf("bad retry: %v %v %v", n0, n1, w)
	}
	c.send(map[string]any{"t": "snap", "n": n1, "i": 0, "of": 1, "d": "s"})
	if p := b2.next("snap"); p["n"] != n1 {
		t.Fatalf("bad chunk: %v", p)
	}
}

func TestSnapQueue(t *testing.T) {
	srv := httptest.NewServer(newServerMux(func(s *Server) { s.snapMinTurn = 2 }))
	defer srv.Close()
	cs, rooms := startGame(t, srv.URL, 3)
	a, b, c := cs[0], cs[1], cs[2]
	waitTurn(a, 3)
	c.conn.CloseNow()
	a.next("left")
	c2 := dial(t, srv.URL)
	c2.send(map[string]any{"t": "rejoin", "code": rooms[2]["code"], "token": rooms[2]["token"], "fresh": true})
	n := c2.next("start")["snap"]
	a.next("snapreq")
	a.send(map[string]any{"t": "snap", "n": n, "i": 0, "of": 2, "d": "x"})
	c2.next("snap")
	// A desync during the transfer waits for its end.
	a.send(map[string]any{"t": "hash", "n": 150, "h": 1})
	b.send(map[string]any{"t": "hash", "n": 150, "h": 2})
	// A fresh rejoin during a transfer that has begun waits for the next.
	b.conn.CloseNow()
	b2 := dial(t, srv.URL)
	b2.send(map[string]any{"t": "rejoin", "code": rooms[1]["code"], "token": rooms[1]["token"], "fresh": true})
	if st := b2.next("start"); st["wait"] != true || st["snap"] != nil {
		t.Fatalf("no wait: %v %v", st["wait"], st["snap"])
	}
	a.send(map[string]any{"t": "snap", "n": n, "i": 1, "of": 2, "d": "y"})
	c2.next("snap")
	// Then the repair, which takes the waiting seat too.
	d := b2.next("desync")
	if d["snap"] == nil || d["from"].(float64) != 0 {
		t.Fatalf("bad queued repair: %v", d)
	}
	if req := a.next("snapreq"); req["n"] != d["snap"] {
		t.Fatalf("bad request: %v", req)
	}
}

func TestSnapTargetDrops(t *testing.T) {
	srv := httptest.NewServer(newServerMux())
	defer srv.Close()
	cs, rooms := startGame(t, srv.URL, 2)
	a, b := cs[0], cs[1]
	a.send(map[string]any{"t": "hash", "n": 150, "h": 1})
	b.send(map[string]any{"t": "hash", "n": 150, "h": 2})
	n := a.next("snapreq")["n"]
	a.send(map[string]any{"t": "snap", "n": n, "i": 0, "of": 2, "d": "x"})
	b.next("snap")
	// B goes in the middle of the transfer; it needs a snapshot when it
	// comes back, even without a reload.
	b.conn.CloseNow()
	a.next("left")
	a.send(map[string]any{"t": "snap", "n": n, "i": 1, "of": 2, "d": "y"})
	a.next("synced")
	b2 := dial(t, srv.URL)
	b2.send(map[string]any{"t": "rejoin", "code": rooms[1]["code"], "token": rooms[1]["token"]})
	st := b2.next("start")
	if req := a.next("snapreq"); st["snap"] == nil || st["snap"] != req["n"] {
		t.Fatalf("no snapshot after a lost transfer: %v %v", st["snap"], req)
	}
}
