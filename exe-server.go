// The whole game as one small program: dist/ZeroSector.exe for Windows and dist/ZeroSector-linux for Linux. build-exe.bat makes
// both; running them needs nothing installed.
//
// This is assets/server.js over again in Go, part by part and under the same names, with the game files stored inside the
// exe. A double-click starts the server and opens the game in the browser. The folder the exe sits in stands in for the
// project folder: results/ is written there, and a .env put there changes the settings the exe was built with.
//
// KEEP IN STEP: whatever changes in assets/server.js has to change here too. Then run build-exe.bat and
// node assets/exe-test.js, which plays the same visit against both servers and compares every answer.
package main

import (
	"bufio"
	"bytes"
	"crypto/sha1"
	"embed"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode"
	"unicode/utf16"
)

// The game files as they were when the exe was built: what the server serves and nothing else from the project. (The font's
// licence travels with the font. An empty assets/brand stops the build: keep at least one image there.)
//
//go:embed index.html config.js assets/game.js assets/three.min.js assets/fonts assets/brand
var inside embed.FS

// The settings as they were when the exe was built: the project's .env.
//
//go:embed .env
var builtIn string

var (
	port int    // the one the server is listening on
	root string // the folder the exe is in

	// only these are ever served (plus images in assets/brand, below)
	files = map[string]string{"/": "index.html", "/index.html": "index.html", "/assets/game.js": "assets/game.js", "/assets/three.min.js": "assets/three.min.js",
		"/assets/fonts/vazirmatn.woff2": "assets/fonts/vazirmatn.woff2", "/config.js": "config.js", "/watch": "index.html", "/admin": "index.html"}
	mime = map[string]string{".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".woff2": "font/woff2",
		".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".webp": "image/webp", ".gif": "image/gif"}
	brand = regexp.MustCompile(`(?i)^/assets/brand/([A-Za-z0-9._-]+\.(?:png|jpe?g|svg|webp|gif))$`) // billboard logo: any image file directly inside assets/brand
	diffs = []string{"easy", "normal", "hard"}
	allowBots bool
)

type client struct {
	id, name          string
	conn              net.Conn
	room, team        int // room: -1 while it is in none
	spec, ready, gone bool
	last, snapAt      time.Time
	since             time.Time // the second in which it has said this many things:
	said              int
	out               chan []byte  // frames on their way out; a nil one means: close the connection once what came before is sent
	pending           atomic.Int64 // bytes waiting in out
}

// Node runs server.js one event at a time. Here every connection has its own goroutine, so one lock stands guard over all of
// the state below: whoever touches it holds mu.
var (
	mu      sync.Mutex
	clients []*client // in the order they connected
	nextID  = 1
	rooms   []*room
	results []result
)

// One server, several rooms. A room is a game of its own, with its own host, teams, settings and match. A player first sees
// every room and who is in it, then picks one (and can come back out and pick another). How many rooms: ROOMS, three if
// nothing says otherwise.
type room struct {
	hostID   string // "" = nobody
	phase    string
	settings struct {
		Bots bool   `json:"bots"`
		Diff string `json:"diff"`
	}
	resultSaved bool
	round       *round // the round being played, as the server follows it (see fair)
}

func addrs() []string {
	out := []string{}
	ifs, _ := net.Interfaces()
	for _, i := range ifs {
		if i.Flags&net.FlagUp == 0 || i.Flags&net.FlagLoopback != 0 {
			continue
		}
		as, _ := i.Addrs()
		for _, a := range as {
			if n, ok := a.(*net.IPNet); ok && n.IP.To4() != nil {
				out = append(out, n.IP.To4().String())
			}
		}
	}
	rank := func(a string) int { // real LAN first, virtual adapters last
		if strings.HasPrefix(a, "192.168.") {
			return 0
		} else if strings.HasPrefix(a, "10.") {
			return 1
		}
		return 2
	}
	sort.SliceStable(out, func(x, y int) bool { return rank(out[x]) < rank(out[y]) })
	for i, a := range out {
		out[i] = "http://" + a + ":" + strconv.Itoa(port)
	}
	return out
}

// jsSpace is what JavaScript's trim() takes off.
func jsSpace(r rune) bool { return r == 0xFEFF || r != 0x85 && unicode.IsSpace(r) }

func clean(s string) string {
	s = strings.Map(func(r rune) rune {
		if strings.ContainsRune("<>&\"'`", r) {
			return -1
		}
		return r
	}, s)
	u := utf16.Encode([]rune(strings.TrimFunc(s, jsSpace))) // 14 characters as JavaScript counts them
	if len(u) > 14 {
		u = u[:14]
		if u[13] >= 0xD800 && u[13] < 0xDC00 { // never half an emoji
			u = u[:13]
		}
	}
	return string(utf16.Decode(u))
}

/* ---------- settings ---------- */
// Everything that can be set is in a .env file: KEY=value lines, and a line starting with # is a comment. The exe carries the
// project's .env as it was when the exe was built; a .env next to the exe changes any of those settings. They are read once,
// when the server starts. Whatever is missing or makes no sense keeps the value the game always had.
var (
	env                                       = map[string]string{}
	maxTeam, rounds, roundSeconds, startMoney int    // players in a team, rounds in a match, and what else every browser that connects is told
	watchKey                                  string // the observer's password ("" = anyone on the network may watch)
	ports                                     []int  // the ports the server may use: the first free one is taken
	envKey                                    = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*$`)
	number                                    = regexp.MustCompile(`^-?[0-9]+$`)
)

func readEnv(text string) {
	for _, l := range strings.Split(text, "\n") {
		l = strings.TrimFunc(l, jsSpace)
		k, v, found := strings.Cut(l, "=")
		k, v = strings.TrimFunc(k, jsSpace), strings.TrimFunc(v, jsSpace)
		if !found || l[0] == '#' || !envKey.MatchString(k) {
			continue
		}
		if len(v) > 1 && (v[0] == '"' || v[0] == '\'') && v[len(v)-1] == v[0] { // "quoted", to keep spaces at the ends
			v = v[1 : len(v)-1]
		}
		env[k] = v
	}
}
func setting(k string, min, max, usual float64) int {
	if !number.MatchString(env[k]) {
		return int(usual)
	}
	n, _ := strconv.ParseFloat(env[k], 64)
	return int(math.Max(min, math.Min(max, n)))
}
func settings() {
	readEnv(builtIn)
	if b, err := os.ReadFile(filepath.Join(root, ".env")); err == nil {
		readEnv(string(b))
	}
	maxTeam, rounds = setting("TEAM_SIZE", 1, 10, 5), setting("ROUNDS", 1, 99, 9)
	roundSeconds, startMoney = setting("ROUND_SECONDS", 20, 3600, 115), setting("START_MONEY", 0, 16000, 800)
	watchKey = env["WATCH_KEY"]
	for _, p := range strings.FieldsFunc(env["PORTS"], func(r rune) bool { return r == ',' || jsSpace(r) }) {
		if n, err := strconv.Atoi(p); err == nil && p[0] >= '0' && p[0] <= '9' && n > 0 && n < 65536 && !slices.Contains(ports, n) {
			ports = append(ports, n)
		}
	}
	if len(ports) == 0 {
		ports = []int{5000, 3000, 4000, 7000, 3333, 6060, 9090, 10080, 9000}
	}
	allowBots = !slices.Contains([]string{"off", "no", "false", "0"}, strings.ToLower(env["BOTS"]))
	level := "normal"
	if slices.Contains(diffs, env["BOT_LEVEL"]) {
		level = env["BOT_LEVEL"]
	}
	for i := setting("ROOMS", 1, 10, 3); i > 0; i-- { // separate games, each with its own lobby
		R := &room{phase: "lobby"}
		R.settings.Bots, R.settings.Diff = allowBots, level
		rooms = append(rooms, R)
	}
}

/* ---------- what a player sends: read the way server.js reads it ---------- */

type msg map[string]json.RawMessage // one message, each value kept as it was written

func toJSON(v any) []byte {
	var b bytes.Buffer
	e := json.NewEncoder(&b)
	e.SetEscapeHTML(false)
	e.Encode(v)
	return bytes.TrimSuffix(b.Bytes(), []byte("\n"))
}

func text(v json.RawMessage) (string, bool) { // v, if it is a string
	var s string
	if len(v) == 0 || v[0] != '"' || json.Unmarshal(v, &s) != nil {
		return "", false
	}
	return s, true
}

func num(v json.RawMessage) (float64, bool) { // v, if it is a number
	if len(v) == 0 || v[0] != '-' && (v[0] < '0' || v[0] > '9') {
		return 0, false
	}
	f, _ := strconv.ParseFloat(string(v), 64)
	return f, true
}

func truthy(v json.RawMessage) bool { // if (v)
	if s, ok := text(v); ok {
		return s != ""
	}
	if f, ok := num(v); ok {
		return f != 0
	}
	return len(v) > 0 && string(v) != "null" && string(v) != "false"
}

func str(v json.RawMessage) string { // String(v || '')
	if s, ok := text(v); ok {
		return s
	}
	if !truthy(v) {
		return ""
	}
	return string(v)
}

func whole(v json.RawMessage, max int) int { // int(v, max): a whole number from 0 to max, and 0 for whatever is not a number
	f, _ := num(v)
	if s, ok := text(v); ok {
		f, _ = strconv.ParseFloat(strings.TrimFunc(s, jsSpace), 64)
	} else if string(v) == "true" {
		f = 1
	}
	f = math.Floor(f)
	if !(f > 0) {
		return 0
	}
	if f > float64(max) {
		return max
	}
	return int(f)
}

/* ---------- match results: kept on disk so they can be read any time, with or without the server ---------- */
// results/results.json is the data; results/results.html is a self-contained page rebuilt after every match (double-click to open).

type player struct {
	N string `json:"n"`
	T int    `json:"t"`
	B int    `json:"b"`
	K int    `json:"k"`
	H int    `json:"h"`
	D int    `json:"d"`
}
type result struct {
	At      string   `json:"at"`
	Dur     int      `json:"dur"`
	Rounds  int      `json:"rounds"`
	Of      int      `json:"of,omitempty"`
	Score   [2]int   `json:"score"`
	Win     int      `json:"win"`
	Diff    string   `json:"diff"`
	Room    int      `json:"room,omitempty"`
	Players []player `json:"players"`
}

func digits(s string) string {
	return strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return r - '0' + '۰'
		}
		return r
	}, s)
}

func fa(n int) string { // toLocaleString('fa-IR'): 1440 -> ۱٬۴۴۰
	s := strconv.Itoa(n)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "٬" + s[i:]
	}
	return digits(s)
}

var months = [...]string{"فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"}

// when is toLocaleString('fa-IR', { dateStyle: 'medium', timeStyle: 'short' }): the local time on the Persian calendar,
// written like ۲۶ آبان ۱۴۰۵، ۱۳:۵۰
func when(at string) string {
	t, err := time.Parse(time.RFC3339, at)
	if err != nil {
		return "Invalid Date"
	}
	t = t.Local()
	gy, gm, days := t.Year(), int(t.Month()), t.Day() // Gregorian to Persian, the usual 33-year arithmetic
	if gm > 2 {
		days += (gy+4)/4 - (gy+100)/100 + (gy+400)/400
	} else {
		days += (gy+3)/4 - (gy+99)/100 + (gy+399)/400
	}
	days += 355666 + 365*gy + [...]int{0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334}[gm-1]
	jy := -1595 + 33*(days/12053)
	days %= 12053
	jy += 4 * (days / 1461)
	days %= 1461
	if days > 365 {
		jy += (days - 1) / 365
		days = (days - 1) % 365
	}
	jm, jd := 7+(days-186)/30, 1+(days-186)%30
	if days < 186 {
		jm, jd = 1+days/31, 1+days%31
	}
	return digits(fmt.Sprintf("%d %s %d، %d:%02d", jd, months[jm-1], jy, t.Hour(), t.Minute()))
}

const pageTop = `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>` + "نتایج بازی‌ها — منطقه صفر" + `</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>` +
	`@font-face{font-family:Vazirmatn;src:url(../assets/fonts/vazirmatn.woff2) format('woff2');font-weight:100 900}` +
	`body{margin:0;background:#0b0f14;color:#e9eef3;font-family:Vazirmatn,Tahoma,sans-serif}.wrap{max-width:880px;margin:0 auto;padding:28px 16px 60px}` +
	`h1{font-size:32px;margin:0 0 6px}h1 span{color:#ff5a45}.sum{opacity:.8;margin-bottom:22px}.sum b{color:#ffc94d}` +
	`.m{background:#121922;border-top:3px solid #4da3ff;margin:14px 0;padding:14px 18px}.m.red{border-color:#ff5a45}.m.draw{border-color:#ffc94d}` +
	`.top{display:flex;gap:18px;flex-wrap:wrap;font-size:13px;opacity:.75}.no{font-weight:800;opacity:1}` +
	`.score{font-size:30px;font-weight:900;margin:8px 0 2px}.score .b{color:#4da3ff}.score .r{color:#ff5a45}.score em{font-style:normal;font-size:14px;font-weight:400;margin-right:16px;color:#ffc94d}` +
	`table{width:100%;border-collapse:collapse;font-size:14px;margin-top:10px}th{text-align:right;font-weight:400;font-size:12px;opacity:.7;padding:4px 8px}td{padding:5px 8px;border-top:1px solid #1e2730}` +
	`th:first-child,td:first-child{width:30px;text-align:center;opacity:.55}th:nth-child(n+3),td:nth-child(n+3){width:64px;text-align:center}td:nth-child(3){font-weight:800}td:nth-child(4){color:#ff9a88}` +
	`tr.tb td:nth-child(2){color:#4da3ff}tr.tr td:nth-child(2){color:#ff5a45}small{opacity:.5;font-size:11px;color:#e9eef3}.none{opacity:.6;margin-top:30px}` +
	// which room a match was played in, and (when the page holds matches of more than one room) buttons to look at one room at a time
	`.rm{color:#ffc94d;font-weight:700}.pick{display:flex;gap:8px;flex-wrap:wrap;margin:-6px 0 18px}.pick button{font:inherit;font-size:13px;color:#e9eef3;background:#121922;border:1px solid #2a3542;padding:5px 16px;cursor:pointer}.pick button.on{border-color:#ffc94d;color:#ffc94d}` +
	// the podium: a gold / silver / bronze star by the first three, and the best player crowned on a gold row (it moves only on the latest match)
	`.star,.crown{font-style:normal;display:inline-block;margin-left:6px}.star{font-size:16px}.crown{font-size:17px}tr.r2 td,tr.r3 td{font-weight:700}` +
	`tr.r1 .star{color:#ffd34d;text-shadow:0 0 9px rgba(255,201,77,.95)}tr.r2 .star{color:#d5dde5;text-shadow:0 0 6px rgba(213,221,229,.5)}tr.r3 .star{color:#d58a48;text-shadow:0 0 6px rgba(213,138,72,.5)}` +
	`tr.r1 td{font-size:16px;font-weight:800;padding-top:8px;padding-bottom:8px;background-color:rgba(255,201,77,.15);border-top-color:rgba(255,201,77,.7)}tr.r1+tr td{border-top-color:rgba(255,201,77,.7)}` +
	`tr.r1 td:first-child{opacity:1}tr.r1.tb td:first-child{color:#4da3ff}tr.r1.tr td:first-child{color:#ff5a45}tr.r1 td:nth-child(2) span{color:#ffc94d}` +
	`tr.r1 em{font-style:normal;margin-right:10px;font-size:11px;font-weight:700;color:#111;background:#ffc94d;padding:1px 9px 2px;border-radius:9px;white-space:nowrap}` +
	`.new tr.r1 td{animation:gold 1.5s ease-in-out infinite}.new tr.r1 .crown{animation:crown 1.1s ease-in-out infinite}` +
	`.new tr.r1 td:nth-child(2) span{background:linear-gradient(90deg,#ffc94d 0%,#ffc94d 36%,#fffbe8 50%,#ffc94d 64%,#ffc94d 100%);background-size:220% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:shine 1.7s linear infinite}` +
	`@keyframes gold{0%,100%{background-color:rgba(255,201,77,.09)}50%{background-color:rgba(255,201,77,.30)}}@keyframes shine{from{background-position:110% 0}to{background-position:-110% 0}}` +
	`@keyframes crown{0%,100%{transform:translateY(0) rotate(-8deg)}50%{transform:translateY(-4px) rotate(8deg)}}` +
	`</style></head><body><div class="wrap"><h1>منطقه <span>صفر</span> — ` + "نتایج بازی‌ها" + `</h1><div class="sum">`

var diffFa = map[string]string{"easy": "آسان", "normal": "معمولی", "hard": "سخت"}

func resultsPage() string {
	var wins [2]int
	draws := 0
	for _, r := range results {
		if r.Win == 0 || r.Win == 1 {
			wins[r.Win]++
		} else {
			draws++
		}
	}
	var b strings.Builder
	b.WriteString(pageTop + fa(len(results)) + ` بازی · برد آبی: <b>` + fa(wins[0]) + `</b> · برد قرمز: <b>` + fa(wins[1]) + `</b>`)
	if draws > 0 {
		b.WriteString(` · مساوی: <b>` + fa(draws) + `</b>`)
	}
	b.WriteString(`</div>`)
	inRooms := []int{} // the rooms with a match on the page; with more than one, the page can show one room at a time
	for _, r := range results {
		if r.Room != 0 && !slices.Contains(inRooms, r.Room) {
			inRooms = append(inRooms, r.Room)
		}
	}
	sort.Ints(inRooms)
	if len(inRooms) > 1 {
		b.WriteString(`<div class="pick"><button class="on" data-r="">همه</button>`)
		for _, n := range inRooms {
			b.WriteString(`<button data-r="` + strconv.Itoa(n) + `">اتاق ` + fa(n) + `</button>`)
		}
		b.WriteString(`</div>`)
	}
	if len(results) == 0 {
		b.WriteString(`<div class="none">هنوز هیچ بازی کاملی ثبت نشده است.</div>`)
	}
	for i := len(results) - 1; i >= 0; i-- { // newest first
		r := results[i]
		class, winner := "draw", "مساوی"
		if r.Win == 1 {
			class, winner = "red", "برنده: تیم قرمز"
		} else if r.Win == 0 {
			class, winner = "blue", "برنده: تیم آبی"
		}
		if i == len(results)-1 {
			class += " new"
		}
		of, in := "", `" data-r=""><div class="top"><span class="no">بازی `+fa(i+1)+`</span>`
		if r.Of != 0 {
			of = ` از ` + fa(r.Of)
		}
		if r.Room != 0 {
			in = `" data-r="` + strconv.Itoa(r.Room) + `"><div class="top"><span class="no">بازی ` + fa(i+1) + `</span><span class="rm">اتاق ` + fa(r.Room) + `</span>`
		}
		b.WriteString(`<div class="m ` + class + in + `<span>` + when(r.At) + `</span><span>` + fa(r.Rounds) + of + ` راند · ` +
			fa(r.Dur/60) + " دقیقه · بات‌ها: " + diffFa[r.Diff] + `</span></div>` +
			`<div class="score"><b class="b">آبی ` + fa(r.Score[0]) + `</b> : <b class="r">` + fa(r.Score[1]) + ` قرمز</b>&zwnj;<em>` + winner + `</em></div>` +
			`<table><tr><th>#</th><th>بازیکن</th><th>کشته</th><th>هدشات</th><th>مرگ</th></tr>`)
		// One table per match, the same as the final ranking shown in the game: everyone in order of kills (then fewer deaths), names in
		// their team's colour, the first three starred gold / silver / bronze and the best player crowned. Players are saved in the
		// game's own order and the sort is stable, so ties fall exactly as they did on screen. Nobody is ranked on zero kills.
		// (&zwnj; keeps a name from being shaped as one word with the label that follows it.)
		ps := slices.Clone(r.Players)
		sort.SliceStable(ps, func(x, y int) bool { return ps[x].K > ps[y].K || ps[x].K == ps[y].K && ps[x].D < ps[y].D })
		for j, p := range ps {
			medal, class := 0, "tb"
			if j < 3 && p.K > 0 {
				medal = j + 1
			}
			if p.T != 0 {
				class = "tr"
			}
			if medal > 0 {
				class += " r" + strconv.Itoa(medal)
			}
			b.WriteString(`<tr class="` + class + `"><td>` + fa(j+1) + `</td><td>`)
			if medal == 1 {
				b.WriteString(`<i class="crown">👑</i>`)
			}
			if medal > 0 {
				b.WriteString(`<i class="star">★</i>`)
			}
			b.WriteString(`<span>` + p.N + `</span>`)
			if p.B != 0 {
				b.WriteString(` <small>بات</small>`)
			}
			if medal == 1 {
				b.WriteString(`&zwnj;<em>بهترین بازیکن</em>`)
			}
			b.WriteString(`</td><td>` + fa(p.K) + `</td><td>` + fa(p.H) + `</td><td>` + fa(p.D) + `</td></tr>`)
		}
		b.WriteString(`</table></div>`)
	}
	b.WriteString(`</div>`)
	if len(inRooms) > 1 {
		b.WriteString(`<script>document.querySelector('.pick').onclick=function(e){var b=e.target.closest('button'),r=b&&b.dataset.r;if(!b)return;document.querySelectorAll('.pick button').forEach(function(x){x.className=x===b?'on':''});` +
			`document.querySelectorAll('.m').forEach(function(m){m.style.display=!r||m.dataset.r===r?'':'none'})}</script>`)
	}
	b.WriteString(`</body></html>`)
	return b.String()
}

func writeResults() error {
	dir := filepath.Join(root, "results")
	file := filepath.Join(dir, "results.json")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(file+".tmp", toJSON(results), 0o644); err != nil { // write-then-rename: a crash never leaves half a file
		return err
	}
	if err := os.Rename(file+".tmp", file); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, "results.html"), []byte(resultsPage()), 0o644)
}

func saveResult(m msg, rm int) { // sent by the host when a match is won; everything in it is treated as untrusted
	var s [2]int
	var list []json.RawMessage
	if json.Unmarshal(m["score"], &list) == nil {
		for i := 0; i < 2 && i < len(list); i++ {
			s[i] = whole(list[i], 99)
		}
	}
	players := []player{}
	list = nil
	json.Unmarshal(m["players"], &list)
	if n := max(12, 2*maxTeam); len(list) > n {
		list = list[:n]
	}
	for _, raw := range list {
		var p msg
		if len(raw) == 0 || raw[0] != '{' && raw[0] != '[' { // not an object
			continue
		}
		json.Unmarshal(raw, &p) // a list counts as an object with nothing in it, as it does in JavaScript
		n, t, b := clean(str(p["n"])), 0, 0
		if n == "" {
			n = "?"
		}
		if f, ok := num(p["t"]); ok && f == 1 {
			t = 1
		}
		if truthy(p["b"]) {
			b = 1
		}
		players = append(players, player{n, t, b, whole(p["k"], 999), whole(p["h"], 999), whole(p["d"], 999)})
	}
	win := -1
	if s[0] > s[1] {
		win = 0
	} else if s[1] > s[0] {
		win = 1
	}
	results = append(results, result{time.Now().UTC().Format("2006-01-02T15:04:05.000Z"), whole(m["dur"], 86400), whole(m["rounds"], 99), rounds, s, win, rooms[rm].settings.Diff, rm + 1, players})
	if len(results) > 1000 {
		results = results[len(results)-1000:]
	}
	if err := writeResults(); err != nil {
		fmt.Fprintln(os.Stderr, "Could not save the match result:", err)
		return
	}
	fmt.Printf("* room %d: match saved: blue %d - %d red  (results/results.html)\n", rm+1, s[0], s[1])
}

/* ---------- HTTP ---------- */
func serve(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Upgrade") != "" && strings.Contains(strings.ToLower(r.Header.Get("Connection")), "upgrade") {
		upgrade(w, r)
		return
	}
	u, query, hasQuery := strings.Cut(r.RequestURI, "?")
	h := w.Header()
	switch u {
	case "/favicon.ico":
		w.WriteHeader(204)
		return
	case "/watch/", "/admin/": // relative file paths need the address without the slash
		u = u[:len(u)-1]
		if hasQuery {
			u += "?" + query
		}
		h.Set("Location", u)
		w.WriteHeader(302)
		return
	case "/results":
		mu.Lock()
		page := resultsPage()
		mu.Unlock()
		h.Set("Content-Type", mime[".html"])
		h.Set("Cache-Control", "no-store")
		io.WriteString(w, page)
		return
	}
	f := files[u]
	if m := brand.FindStringSubmatch(u); f == "" && m != nil && !strings.Contains(m[1], "..") {
		f = "assets/brand/" + m[1]
	}
	d, err := inside.ReadFile(f)
	if f == "" || err != nil {
		h["Content-Type"] = nil // an image that is not there is answered without a type, as server.js does
		if f == "" {
			h.Set("Content-Type", "text/plain")
		}
		w.WriteHeader(404)
		io.WriteString(w, "not found")
		return
	}
	h.Set("Content-Type", mime[strings.ToLower(path.Ext(f))])
	h.Set("Cache-Control", "no-store")
	w.Write(d)
}

/* ---------- WebSocket (RFC 6455, text frames only) ---------- */
func frame(p []byte, op byte) []byte {
	n := len(p)
	h := []byte{0x80 | op, byte(n)}
	if n >= 65536 {
		h = binary.BigEndian.AppendUint64([]byte{0x80 | op, 127}, uint64(n))
	} else if n >= 126 {
		h = []byte{0x80 | op, 126, byte(n >> 8), byte(n)}
	}
	return append(h, p...)
}

// write never waits: frames queue up behind a slow connection, as they do in Node.
func write(c *client, fr []byte) {
	if c.gone {
		return
	}
	select {
	case c.out <- fr:
		c.pending.Add(int64(len(fr)))
	default: // thousands of frames behind: this one is not coming back
		c.conn.Close()
	}
}
func send(c *client, obj any) { write(c, frame(toJSON(obj), 1)) }

// droppable: position updates that are obsolete a moment later. A peer whose connection is backed up (slow Wi-Fi,
// frozen tab) simply misses them instead of piling up megabytes of stale data behind it.
func broadcast(rm int, obj any, except *client, droppable bool) { // to everyone in that room (-1: everyone who is in no room yet)
	fr := frame(toJSON(obj), 1)
	for _, c := range clients {
		if c == except || !c.ready || c.room != rm || droppable && c.pending.Load() > 262144 {
			continue
		}
		write(c, fr)
	}
}

func upgrade(w http.ResponseWriter, r *http.Request) {
	hj, ok := w.(http.Hijacker)
	if !ok {
		return
	}
	conn, rw, err := hj.Hijack()
	if err != nil {
		return
	}
	key := r.Header.Get("Sec-WebSocket-Key")
	if key == "" || strings.ToLower(r.Header.Get("Upgrade")) != "websocket" {
		conn.Close()
		return
	}
	acc := sha1.Sum([]byte(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
	conn.Write([]byte("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + base64.StdEncoding.EncodeToString(acc[:]) + "\r\n\r\n"))
	c := &client{conn: conn, name: "بازیکن", room: -1, team: -1, last: time.Now(), out: make(chan []byte, 4096)}
	mu.Lock()
	c.id = "p" + strconv.Itoa(nextID)
	nextID++
	clients = append(clients, c)
	mu.Unlock()
	go func() { // the one place this connection is written to
		for fr := range c.out {
			if fr == nil {
				break
			}
			if _, err := conn.Write(fr); err != nil {
				break
			}
			c.pending.Add(-int64(len(fr)))
		}
		conn.Close() // onData below sees it and the client is dropped
	}()
	onData(c, rw.Reader)
	mu.Lock()
	drop(c)
	mu.Unlock()
}

func onData(c *client, r *bufio.Reader) { // returns when the connection is over
	var frag []byte
	var h, mask [8]byte
	for {
		if _, err := io.ReadFull(r, h[:2]); err != nil {
			return
		}
		fin, op, masked, n := h[0]&0x80 != 0, h[0]&0x0f, h[1]&0x80 != 0, uint64(h[1]&0x7f)
		if n == 126 {
			if _, err := io.ReadFull(r, h[:2]); err != nil {
				return
			}
			n = uint64(binary.BigEndian.Uint16(h[:2]))
		} else if n == 127 {
			if _, err := io.ReadFull(r, h[:8]); err != nil {
				return
			}
			n = binary.BigEndian.Uint64(h[:8])
		}
		if n > 1<<20 {
			return
		}
		if masked {
			if _, err := io.ReadFull(r, mask[:4]); err != nil {
				return
			}
		}
		p := make([]byte, n)
		if _, err := io.ReadFull(r, p); err != nil {
			return
		}
		if masked {
			for i := range p {
				p[i] ^= mask[i&3]
			}
		}
		if op == 8 {
			return
		}
		mu.Lock()
		c.last = time.Now()
		if op == 9 {
			write(c, frame(p, 10))
		} else if op == 1 || op == 0 {
			if len(frag)+len(p) > 1<<20 { // a message in pieces is held to the same megabyte as one in a single piece
				mu.Unlock()
				return
			}
			frag = append(frag, p...)
			if fin {
				onMsg(c, frag)
				frag = nil
			}
		}
		mu.Unlock()
	}
}

/* ---------- rooms / lobby / relay ---------- */
type entry struct { // one line of a room's list of who is in it
	ID   string `json:"id"`
	Name string `json:"name"`
	Team int    `json:"team"`
	Spec int    `json:"spec,omitempty"`
}

func count(rm, t int) int {
	n := 0
	for _, c := range clients {
		if c.ready && c.room == rm && c.team == t {
			n++
		}
	}
	return n
}
func byID(id string) *client {
	for _, c := range clients {
		if c.id == id {
			return c
		}
	}
	return nil
}
func roster(rm int) []entry { // who is in that room
	players := []entry{}
	for _, c := range clients {
		if c.ready && c.room == rm && c.spec {
			players = append(players, entry{c.id, c.name, -1, 1})
		} else if c.ready && c.room == rm {
			players = append(players, entry{c.id, c.name, c.team, 0})
		}
	}
	return players
}

// Whoever is in no room yet is kept up to date on all of them: who is where, and which rooms have a match on.
func hall() {
	type summary struct {
		Phase   string  `json:"phase"`
		Players []entry `json:"players"`
	}
	list := make([]summary, len(rooms))
	for i, R := range rooms {
		list[i] = summary{R.phase, roster(i)}
	}
	broadcast(-1, map[string]any{"t": "rooms", "rooms": list, "addrs": addrs()}, nil, false)
}
func lobby(rm int) {
	R := rooms[rm]
	var host any
	if R.hostID != "" {
		host = R.hostID
	}
	broadcast(rm, map[string]any{"t": "lobby", "room": rm, "players": roster(rm), "host": host, "settings": R.settings, "phase": R.phase, "addrs": addrs()}, nil, false)
	hall()
}
func autoTeams(rm int) {
	for _, c := range clients {
		if c.ready && c.room == rm && !c.spec && c.team < 0 {
			if count(rm, 0) <= count(rm, 1) {
				c.team = 0
			} else {
				c.team = 1
			}
		}
	}
}
func leave(c *client) { // out of its room: it is changing rooms, or it has gone altogether
	if c.room < 0 {
		return
	}
	rm, R := c.room, rooms[c.room]
	c.room, c.team = -1, -1
	if R.hostID == c.id {
		R.hostID = ""
		for _, o := range clients {
			if o.ready && o.room == rm && !o.spec {
				R.hostID = o.id
				break
			}
		}
	}
	if R.hostID == "" {
		R.phase, R.round = "lobby", nil
	} else if R.round != nil && R.round.in[c.id] != nil {
		R.round.in[c.id].dead = true
	}
	lobby(rm)
	broadcast(rm, map[string]any{"t": "left", "id": c.id}, nil, false)
}

/* ---------- fair play ---------- */
// Every browser plays its own soldier, and the host's browser also runs the match and the bots: the game has no other referee.
// So the server does what it can with the messages that pass through it, and passes on only what could be true (the rules are
// spelled out in server.js, above its fair()). What it cannot see is where a soldier really is, what they can see, and what
// they paid for; and the host is taken at their word.
type gunSpec struct {
	name    string  // as a hit names it
	rate    float64 // seconds between shots
	mag     int
	reload  float64 // seconds
	pellets int
	most    float64 // the most one hit does
}
type gun struct { // one soldier's use of one weapon in a round
	left, owed int
	tok        float64
	at         time.Time
}
type soldier struct {
	hurt float64
	dead bool
	guns map[string]*gun
}
type round struct {
	live bool
	in   map[string]*soldier
}

var guns = map[string]gunSpec{ // as in game.js
	"pistol": {"P9", .14, 12, 1.5, 1, 71}, "smg": {"Vex", .068, 32, 1.9, 1, 50}, "shotgun": {"Brute", .8, 6, 2.6, 9, 40},
	"rifle": {"AR-K", .098, 30, 2.3, 1, 81}, "sniper": {"Lynx", 1.2, 5, 3, 1, 287}, "knife": {"چاقو", .45, 1e9, 0, 1, 221},
}
var hostSays, own = []string{"round", "live", "rend", "over", "sync", "b", "bx"}, []string{"shot", "knife", "hit", "nade", "boom", "bhit"}

const most = 165 // damage nobody survives (100 health; full armour takes 38% off a hit)

func plus(v json.RawMessage) float64 { // +v, for what turns up: a number, a number in quotes, true
	if f, ok := num(v); ok {
		return f
	}
	if s, ok := text(v); ok {
		if s = strings.TrimFunc(s, jsSpace); s == "" {
			return 0
		}
		f, err := strconv.ParseFloat(s, 64)
		if err != nil {
			return math.NaN()
		}
		return f
	}
	if string(v) == "true" {
		return 1
	}
	if string(v) == "false" || string(v) == "null" {
		return 0
	}
	return math.NaN()
}

func fair(c *client, R *room, m msg) bool { // may this game message be passed on? (it also keeps the books of the round)
	k, _ := text(m["k"])
	host, rd, now := c.id == R.hostID, R.round, time.Now()
	if k == "s" {
		return true
	}
	if slices.Contains(hostSays, k) {
		if !host {
			return false
		}
		if k == "round" {
			R.round = &round{in: map[string]*soldier{}}
			var list []json.RawMessage
			json.Unmarshal(m["r"], &list)
			for _, raw := range list {
				var r msg
				if json.Unmarshal(raw, &r) == nil {
					if id, ok := text(r["id"]); ok {
						R.round.in[id] = &soldier{guns: map[string]*gun{}}
					}
				}
			}
		} else if rd != nil && (k == "live" || k == "rend" || k == "over") {
			rd.live = k == "live"
		}
		return true
	}
	if k == "died" {
		v, isText := text(m["v"])
		o := byID(v)
		if !(isText && v == c.id) && !(host && !(isText && o != nil && o.room == c.room)) {
			return false
		}
		if rd != nil && isText && rd.in[v] != nil {
			rd.in[v].dead = true
		}
		return true
	}
	o, oText := text(m["o"])
	mine := oText && o == c.id
	if !slices.Contains(own, k) || !mine && !(host && oText && byID(o) == nil) { // (the host speaks for its bots as well)
		return false
	}
	if k == "nade" || k == "boom" {
		return true
	}
	if k == "bhit" {
		d := plus(m["d"])
		return d > 0 && d <= guns["sniper"].most
	}
	if rd == nil || rd.in[o] == nil || rd.in[o].dead || !rd.live {
		return false
	}
	me, key := rd.in[o], ""
	switch k {
	case "hit":
		if cause, ok := text(m["c"]); ok {
			for name, G := range guns {
				if G.name == cause {
					key = name
				}
			}
		}
	case "knife":
		key = "knife"
	default:
		if w, ok := text(m["w"]); ok && w != "knife" {
			key = w
		}
	}
	G, known := guns[key]
	if !known {
		return false
	}
	g := me.guns[key]
	if g == nil {
		g = &gun{left: G.mag, tok: 3}
		me.guns[key] = g
	}
	if k == "hit" {
		to, toText := text(m["to"])
		d := plus(m["d"])
		if !toText || rd.in[to] == nil || rd.in[to].dead || !(d > 0 && d <= G.most) || mine && g.owed >= G.pellets {
			return false
		}
		if mine {
			g.owed++
		}
		rd.in[to].hurt += d
		return true
	}
	if !mine { // a bot's shot: the host's business
		return true
	}
	since := now.Sub(g.at).Seconds() * 1000
	if since > G.reload*700 { // a pause long enough to have reloaded
		g.left = G.mag
	}
	g.tok, g.at = math.Min(3, math.Min(1+.3/G.rate, g.tok+since/(G.rate*1000))), now // (a few at once are let through: the network bunches messages)
	if g.left < 1 || g.tok < 1 {
		return false
	}
	g.left, g.tok, g.owed = g.left-1, g.tok-1, max(0, g.owed-G.pellets)
	return true
}

func onMsg(c *client, s []byte) {
	var m msg
	if json.Unmarshal(bytes.ToValidUTF8(s, []byte("�")), &m) != nil || m == nil {
		return
	}
	if now := time.Now(); now.Sub(c.since) >= time.Second {
		c.since, c.said = now, 0
	}
	if c.said++; c.said > 1000 { // a flood: the busiest host there can be says a few hundred things a second
		drop(c)
		return
	}
	var R *room // the room this client is in, if it is in one
	if c.room >= 0 {
		R = rooms[c.room]
	}
	switch t, _ := text(m["t"]); t {
	case "hello":
		if c.ready {
			return
		}
		if truthy(m["spec"]) { // observer: watches only. Never in a team, never the host, and nothing it sends is relayed
			if watchKey != "" && str(m["key"]) != watchKey { // with a password set, the address is /watch?key=PASSWORD
				send(c, map[string]any{"t": "denied"})
				write(c, nil)
				return
			}
			c.spec = true
		}
		c.name = clean(str(m["name"]))
		kind := " joined ("
		if c.spec {
			kind = " joined as observer ("
		}
		if c.name == "" && c.spec {
			c.name = "ناظر"
		} else if c.name == "" {
			c.name = "بازیکن" + c.id[1:]
		}
		c.ready = true
		send(c, map[string]any{"t": "welcome", "id": c.id, "game": map[string]any{"allowBots": allowBots, "teamSize": maxTeam, "rounds": rounds, "roundSeconds": roundSeconds, "startMoney": startMoney}})
		fmt.Printf("+ %s%s%d online)\n", c.id, kind, len(clients))
		hall() // connected, but in no room yet: here is the list of them
	case "room": // into a room, or (anything that is not a room) back out to the list of rooms
		if !c.ready {
			return
		}
		to, inside := -1, 0
		if f, ok := num(m["room"]); ok && f == math.Trunc(f) && f >= 0 && f < float64(len(rooms)) {
			to = int(f)
		}
		for _, o := range clients {
			if o.ready && o.room == to && !o.spec {
				inside++
			}
		}
		if to == c.room || to >= 0 && !c.spec && inside >= 2*maxTeam { // already there, or the room has its two full teams
			return
		}
		leave(c)
		if to < 0 {
			return
		}
		c.room = to
		if rooms[to].hostID == "" && !c.spec { // the first player into a room is its host
			rooms[to].hostID = c.id
		}
		lobby(to)
	case "name":
		if n := clean(str(m["name"])); n != "" && c.ready {
			c.name = n
			if R != nil {
				lobby(c.room)
			}
		}
	case "team":
		if R == nil || c.spec {
			return
		}
		team := -1
		if f, ok := num(m["team"]); ok && (f == 0 || f == 1) {
			team = int(f)
		}
		if team >= 0 && c.team != team && count(c.room, team) >= maxTeam {
			return
		}
		c.team = team
		lobby(c.room)
	case "set":
		if R == nil || c.id != R.hostID {
			return
		}
		if b := string(m["bots"]); allowBots && (b == "true" || b == "false") {
			R.settings.Bots = b == "true"
		}
		if d, ok := text(m["diff"]); allowBots && ok && slices.Contains(diffs, d) {
			R.settings.Diff = d
		}
		lobby(c.room)
	case "phase":
		if R == nil || c.id != R.hostID {
			return
		}
		R.phase, R.round = "lobby", nil
		if p, _ := text(m["phase"]); p == "game" {
			R.phase = "game"
			autoTeams(c.room)
			R.resultSaved = false
		}
		lobby(c.room)
	case "result": // one result per match, from the host, while the match is still on
		if R == nil || c.id != R.hostID || R.phase != "game" || R.resultSaved {
			return
		}
		R.resultSaved = true
		saveResult(m, c.room)
	case "snap": // a watcher who arrives in the middle of a match asks the host where things stand
		if R == nil {
			return
		}
		h := byID(R.hostID)
		if !c.spec || R.phase != "game" || h == nil || time.Since(c.snapAt) < 800*time.Millisecond {
			return
		}
		c.snapAt = time.Now()
		send(h, map[string]any{"t": "snapreq", "id": c.id})
	case "snapto": // ...and the host's answer goes to that watcher only
		to, _ := text(m["to"])
		d := byID(to)
		if R == nil || c.id != R.hostID || d == nil || !d.spec || d.room != c.room {
			return
		}
		o := msg{"t": json.RawMessage(`"g"`), "k": json.RawMessage(`"snap"`), "f": json.RawMessage(`"` + c.id + `"`)}
		if s, ok := m["s"]; ok {
			o["s"] = s
		}
		send(d, o)
	case "g": // game traffic: relay to everyone else in the room, tagged with the sender id
		if R == nil || c.spec {
			return
		}
		if !fair(c, R, m) {
			return
		}
		m["f"] = json.RawMessage(`"` + c.id + `"`)
		k, _ := text(m["k"])
		broadcast(c.room, m, c, k == "s" || k == "b" || k == "sync")
		if to, _ := text(m["to"]); k == "hit" && byID(to) != nil { // more than anyone survives, and their page has not said so: the server does
			if v := R.round.in[to]; v.hurt >= most {
				v.dead = true
				h, by := 0, str(m["o"])
				if truthy(m["h"]) {
					h = 1
				}
				broadcast(c.room, map[string]any{"t": "g", "k": "died", "v": to, "a": by, "h": h, "c": clean(str(m["c"])), "f": to}, nil, false)
			}
		}
	}
}
func drop(c *client) {
	if c.gone {
		return
	}
	c.gone = true
	clients = slices.DeleteFunc(slices.Clone(clients), func(o *client) bool { return o == c })
	close(c.out)
	c.conn.Close()
	if !c.ready {
		return
	}
	fmt.Printf("- %s left (%d online)\n", c.id, len(clients))
	leave(c)
}

/* ---------- start ---------- */
func main() {
	if exe, err := os.Executable(); err == nil {
		root = filepath.Dir(exe)
	}
	settings()
	if b, err := os.ReadFile(filepath.Join(root, "results", "results.json")); err == nil && json.Unmarshal(b, &results) != nil {
		results = nil
	}
	for i := range results {
		if results[i].Players == nil {
			results[i].Players = []player{}
		}
	}
	if len(results) > 0 { // the page on disk is rebuilt from the data at every start, so it always follows the current layout and wording
		os.WriteFile(filepath.Join(root, "results", "results.html"), []byte(resultsPage()), 0o644)
	}

	// Windows (Hyper-V/WSL) often reserves whole port ranges, and other apps may hold a port: walk the list (PORTS) until one works.
	var ln net.Listener
	var err error
	for _, p := range ports {
		if ln, err = net.Listen("tcp", ":"+strconv.Itoa(p)); err == nil { // no host given: IPv4 and IPv6, so both localhost and the LAN address work
			port = p
			break
		}
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "Server error:", err)
		fmt.Fprintln(os.Stderr, "Press Enter to close.") // this window was opened by a double-click: do not let it vanish with the reason
		fmt.Scanln()
		os.Exit(1)
	}

	a, here := addrs(), "http://localhost:"+strconv.Itoa(port)
	watch := here
	fmt.Println("\n  ZERO SECTOR - LAN server is running\n  ------------------------------------")
	fmt.Println("  On this PC open:      " + here)
	if len(a) > 0 {
		watch = a[0]
		fmt.Println("  Other players open:   " + a[0])
		for _, x := range a[1:] {
			fmt.Println("                        " + x + "   (alternative)")
		}
	} else {
		fmt.Println("  No network adapter found - only this PC can connect.")
	}
	if watchKey != "" {
		watch += "/watch?key=" + watchKey
	} else {
		watch += "/watch"
	}
	fmt.Println("  Watch only (observer): " + watch)
	fmt.Printf("  Rooms: %d    Rounds in a match: %d    (settings: a .env file next to this program)\n", len(rooms), rounds)
	fmt.Println("\n  Everyone must be on the same network. If others cannot connect,")
	if runtime.GOOS == "windows" {
		fmt.Println("  allow ZeroSector in the Windows Firewall prompt (Private networks).")
	} else {
		fmt.Println("  open port " + strconv.Itoa(port) + " in this machine's firewall.")
	}
	fmt.Println("  Keep this window open while playing. Closing it stops the game.")
	fmt.Println()

	go func() { // keep-alive: ping everyone, drop silent peers
		for range time.Tick(10 * time.Second) {
			mu.Lock()
			now, ping := time.Now(), frame(nil, 9)
			for _, c := range clients {
				if now.Sub(c.last) > 30*time.Second {
					drop(c)
				} else {
					write(c, ping)
				}
			}
			mu.Unlock()
		}
	}()
	if os.Getenv("NO_BROWSER") == "" { // whoever double-clicked the program was told nothing: open the game for them
		opener := []string{"xdg-open"} // Linux; on a server with no desktop there is no such thing, and nothing happens
		if runtime.GOOS == "windows" {
			opener = []string{"rundll32", "url.dll,FileProtocolHandler"}
		}
		exec.Command(opener[0], append(opener[1:], here)...).Start()
	}
	fmt.Fprintln(os.Stderr, "Server error:", http.Serve(ln, http.HandlerFunc(serve)))
}
