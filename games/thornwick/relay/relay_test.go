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
