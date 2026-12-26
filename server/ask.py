"""Things kevinGPT can do himself, even with the PC off: timers, reminders, weather, today's plan, the wake word."""
import json, os, re, threading, time, urllib.request
from datetime import datetime, timedelta

import ssl
try:
    import certifi
    TLS = ssl.create_default_context(cafile=certifi.where())
except ImportError:
    TLS = ssl.create_default_context()

DATA = os.environ.get('KEVIN_DATA') or os.path.join(os.path.expanduser('~'), '.kevingpt')
STORE = os.path.join(DATA, 'timers.json')
TODO = os.path.join(DATA, 'To-do.md')
NAME = ''   # who he's talking to, set from the settings
_lock = threading.RLock()

# ---------- "hey kevin" ----------
# only "hey kevinGPT" counts, plain "hey kevin" is ignored. the listener often mishears the "hey", so that part is loose and the GPT is strict
KEV = r"(?:\w{0,4}k\w{0,2}[aeiou]v[aeiou]ns?|\w{0,3}haven|cabin|\w{0,2}kvi?e?n)"
GPT = r"(?:g\W*p\W*[tc]\w?|gp\b|g\W*b\W*t|j\W*p\W*t|chat ?gpt)"
NOT = r"(?!(?:\w+\W+)?(?:to|with|on|about|like|for|is|was|that|this|and|or|of|im|i'm|you're|he's|it's|using|made|not|my|your)\b[^\w']+\w*k)"
W1 = re.compile(rf"^\W*{NOT}(?:[\w']{{1,7}}\W+){{0,2}}{KEV}\W*{GPT}(?![a-z])", re.I)
def wake(text):
    """None if he wasn't called, otherwise whatever was said after his name ('' if nothing)"""
    m = W1.match(text or '')
    if not m: return None
    rest = re.split(rf"(?:\bhey\W+)?\b{KEV}\W*{GPT}(?![a-z])", text[m.end():], flags=re.I)[0].strip(' ,.!?-')   # it sometimes hears the same line twice
    return rest if len(rest) > 2 else ''

# ---------- numbers and times ----------
ONES = dict(zip('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(), range(20)))
TENS = dict(zip('twenty thirty forty fifty sixty seventy eighty ninety'.split(), range(20, 100, 10)))
def digits(t):
    t = t.lower().replace('’', "'")
    t = re.sub(r'\bhalf (?:an |a )?hour\b', '30 minutes', t); t = re.sub(r'\bquarter (?:of an )?hour\b', '15 minutes', t)
    t = re.sub(r'\b(?:an|one) hour and a half\b', '90 minutes', t); t = re.sub(r'\b(\w+) and a half (hour|minute)s?\b', lambda m: f"{m[1]} {m[2]}s 30 {'minutes' if m[2] == 'hour' else 'seconds'}", t)
    t = re.sub(r'\b(?:a couple(?: of)?)\b', '2', t); t = re.sub(r'\b(?:an?) (?=(?:hour|minute|second)\b)', '1 ', t)
    t = re.sub(r'\b(' + '|'.join(TENS) + r')[- ](' + '|'.join(list(ONES)[1:10]) + r')\b', lambda m: str(TENS[m[1]] + ONES[m[2]]), t)
    return re.sub(r'\b(' + '|'.join([*TENS, *ONES]) + r')\b', lambda m: str({**TENS, **ONES}[m[1]]), t)
UNIT = r'(hours?|hrs?|minutes?|mins?|seconds?|secs?)'
def span(t):
    f = re.findall(rf'(\d+(?:\.\d+)?)[- ]*{UNIT}\b', t)
    return sum(float(n) * (3600 if u[0] == 'h' else 60 if u[0] == 'm' else 1) for n, u in f)
def clock_time(t, now):
    m = re.search(r"\b(?:at|for|by)\s+(noon|midnight|\d{1,2}(?::?[0-5]\d)?)\s*(a\.?m\b\.?|p\.?m\b\.?)?(?:\s*o'?clock)?(?!\s*(?:hour|min|sec|\d))", t)
    if not m: return None
    if m[1] in ('noon', 'midnight'): h, mi, ap = (12 if m[1] == 'noon' else 0), 0, 'set'
    else:
        d = re.fullmatch(r'(\d{1,2}?):?([0-5]\d)?', m[1]); h, mi, ap = int(d[1]), int(d[2] or 0), (m[2] or '')[:1]
    if h > 23: return None
    if ap == 'p' and h < 12: h += 12
    if ap == 'a' and h == 12: h = 0
    d = now.replace(hour=h, minute=mi, second=0, microsecond=0); tom = 'tomorrow' in t
    if tom: d += timedelta(days=1)
    if not ap and h <= 12 and not tom:
        if re.search(r'tonight|evening|afternoon', t) and h < 12: d += timedelta(hours=12)
        while d <= now: d += timedelta(hours=12)      # "at 5" means the next 5 o'clock
    elif d <= now: d += timedelta(days=1)
    return d.timestamp()
def nice(s):
    s = int(round(s)); h, m, q = s // 3600, s % 3600 // 60, s % 60; o = []
    for n, u in ((h, 'hour'), (m, 'minute'), (q if not h else 0, 'second')):
        if n: o.append(f"{n} {u}{'s' if n > 1 else ''}")
    return ' and '.join(o) or 'no time'
def at_text(ts, now):
    d = datetime.fromtimestamp(ts); s = d.strftime('%I:%M %p').lstrip('0').replace(':00 ', ' ')
    return s + (' tomorrow' if d.date() > now.date() else '')

# ---------- saved timers (they survive a restart) ----------
def timers():
    with _lock:
        try: return json.load(open(STORE))
        except Exception: return []
def keep(L):
    with _lock:
        with open(STORE + '.new', 'w') as f: json.dump(L, f)
        os.replace(STORE + '.new', STORE)
def add(due, label, kind):
    with _lock:
        L = timers(); i = max([x['id'] for x in L], default=0) + 1
        L.append({'id': i, 'due': due, 'label': label, 'kind': kind}); L.sort(key=lambda x: x['due']); keep(L)
def drop(i):
    with _lock: keep([x for x in timers() if x['id'] != i])
def ring_text(x):
    late = time.time() - x['due'] > 600
    if x['kind'] == 'reminder': return ("I was supposed to remind you a while ago. " if late else f"Yo{' ' + NAME if NAME else ''}, reminder. ") + cap(x['label']) + '.'
    return f"Yo, your {x['label'] + ' ' if x['label'] else ''}timer's done."
cap = lambda s: s[:1].upper() + s[1:]
def yours(s):   # "call my mom" -> "call your mom"
    return re.sub(r'\b(my|me|myself|i|i\'m)\b', lambda m: {'my': 'your', 'me': 'you', 'myself': 'yourself', 'i': 'you', "i'm": "you're"}[m[1].lower()], s, flags=re.I)

# ---------- weather ----------
CODES = [((0,), 'clear', 'sun'), ((1, 2), 'partly cloudy', 'part'), ((3,), 'cloudy', 'cloud'), ((45, 48), 'foggy', 'fog'), ((51, 53, 55, 56, 57), 'drizzling', 'rain'),
         ((61, 63, 65, 66, 67, 80, 81, 82), 'raining', 'rain'), ((71, 73, 75, 77, 85, 86), 'snowing', 'snow'), ((95, 96, 99), 'stormy', 'storm')]
_w = {'t': 0, 'd': None, 'try': 0}
def code(c): return next(((w, i) for k, w, i in CODES if c in k), ('okay', 'cloud'))
def weather(c, wait=True):
    if _w['d'] and time.time() - _w['t'] < 1200: return _w['d']
    if c.get('lat') is None or c.get('lon') is None: return None   # no city picked, so nothing is looked up
    if not wait or time.time() - _w['try'] < 45: return _w['d'] if time.time() - _w['t'] < 10800 else None
    _w['try'] = time.time()
    try:
        u = ('https://api.open-meteo.com/v1/forecast?latitude=%s&longitude=%s&current=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
             '&temperature_unit=%s&timezone=auto&forecast_days=3') % (round(float(c['lat']), 2), round(float(c['lon']), 2), 'celsius' if c.get('units') == 'c' else 'fahrenheit')
        with urllib.request.urlopen(u, timeout=8, context=TLS) as r: d = json.load(r)
        cur, day = d['current'], d['daily']; w, i = code(cur['weather_code'])
        if i == 'sun' and not cur.get('is_day', 1): i = 'moon'
        days = [{'w': code(day['weather_code'][k])[0], 'i': code(day['weather_code'][k])[1], 'hi': round(day['temperature_2m_max'][k]), 'lo': round(day['temperature_2m_min'][k]), 'rain': day['precipitation_probability_max'][k] or 0} for k in range(3)]
        _w.update(t=time.time(), d={'now': round(cur['temperature_2m']), 'w': w, 'i': i, 'days': days})
    except Exception as e: print('weather:', e, flush=True); return _w['d'] if time.time() - _w['t'] < 10800 else None
    return _w['d']

# ---------- to-do list (To-do.md in his data folder) ----------
def todos():
    try: return [re.sub(r'\[\[|\]\]|[*_`]', '', m).strip() for m in re.findall(r'^\s*- \[ \] (.+)$', open(TODO, encoding='utf-8').read(), re.M)]
    except Exception: return []
def add_todo(s):
    with _lock:
        t = open(TODO, encoding='utf-8').read() if os.path.exists(TODO) else '# To-do\n'
        with open(TODO, 'w', encoding='utf-8') as f: f.write(t.rstrip('\n') + f'\n- [ ] {s}\n')

# ---------- easter egg: "go bella mode" swaps his face for the drawing that friend made ----------
LOOKS = {'bella': ('bella bela belle bells bellas bell bellah', "Bella mode. Damn, look at me. I look adorable."),
         'christian': ('christian kristian cristian christians christine christen kristen christianmode', "Christian mode. Yo, why are my teeth like that?"),
         'kevin': ('kevin kevins kevan keven kevon', "Kevin mode. I drew this one myself. It's a masterpiece, dog."),
         'julian': ('julian julien julians gillian jillian julianne juliane julie juliana', "Julian mode. At least he gave me a belt."),
         'jennezza': ('jennezza jenneza jeneza jenezza janessa jenessa jennessa genesa genessa janeza vanessa janesa jinessa ginessa genesis jeanessa johnessa', "Jennezza mode. Where's the rest of me, bro?")}
def look(t):
    """None if it isn't a mode, '' for normal, otherwise whose drawing"""
    import difflib
    t = re.sub(r"[^a-z' ]", ' ', t.lower()); t = re.sub(r'\s+', ' ', t).strip()
    if re.search(r"^(?:please |ok |okay )?(?:go|change|switch|turn) (?:it )?back(?: please| now)?$", t): return ''
    m = re.fullmatch(r"(?:please |yo |ok |okay |hey |now |can you |could you )*(?:stop|exit|quit|leave|end|cancel|get out of|turn off|no more)(?: the| this| being| with)? ?((?:[a-z']+ ){0,2}?)(?:mode|drawing)(?: please| now| off)?", t)
    if m and (m[1].strip() in ('', 'the', 'this', 'that', 'drawing') or look(f'go {m[1].strip()} mode')): return ''
    t = re.sub(r'(\b(?:mode|mood)) (?:real quick|for (?:me|a (?:sec|second|minute|bit))|again|right now|bro|dog|man|dude|yo|thanks|thank you)\b.*$', r'\1', t)
    t = re.sub(r'^((?:go |go to |switch to )?[a-z]+?) ?(?:more?|moore|mohr|moor|mower)$', r'\1 mode', t) if re.match(r'(?:go |go to |switch to )?(?:bel|christ|krist|kev|jul|j[ae]n)', t) else t
    m = re.fullmatch(r"(?:please |yo |hey )?(?:(?:go|switch|change|turn|be|do|show me|give me)(?: (?:in)?to| into| on| it to)? )?([a-z]+)(?: please| now)?", t)
    if m:   # just the name, or "switch to bella"
        for k, (v, _) in LOOKS.items():
            if (m[1] == k or m[1] in v.split() and ' ' in t) and (k != 'kevin' or re.match(r'switch|change|turn', t)): return k
        if m[1] in ('normal', 'regular', 'default'): return ''
    if re.search(r'\b(?:normal|regular|default|original|pixel) (?:mode|mood|mod|moe|face|kevin)\b|\b(?:back to|go|be) normal\b', t): return ''
    # short "go b..." lines: the start of the name is enough, he often hears "bella mode" as "bellomour"
    m = re.fullmatch(r"(?:please )?go(?:ing)? ?(?:to |into |in )?(?:(bel+[aeiou]?|b[ae]l+a)|(chri|kri|cri|kry)|(kev|kav)|(jul|jil|gil|jewel)|(j[ae]?n[eai]|gen[aei]|jin|gin|jez|jnez|van[ei]s))[a-z']*(?: ?(?:a |of )?m[a-z]{1,4})?(?: please| now)?", t)
    if m: return list(LOOKS)[m.lastindex - 1]
    m = re.search(r"\b((?:[a-z']+ )?[a-z']+?) ?(?:mode|mood|mod|moat|mold|mowed|moe|mo)\b\s*(?:please|now|bro|dog)?$", t)
    if not m or len(t.split()) > 8: return None
    w = m[1].split(); both = {w[-1], ''.join(w)}; both |= {x[2:] for x in both if re.match(r'go(?!nna|ing|od|t)[a-z]{4,}', x)}
    for k, (v, _) in LOOKS.items():
        if both & set(v.split()): return k
    if not re.search(r'\bgo|\b(?:go|goes|going|do|to|into|enter|switch|turn|activate|be|show)\b', t): return None
    for x in both:
        for k, (v, _) in LOOKS.items():
            if len(x) > 3 and difflib.get_close_matches(x, v.split(), 1, .74): return k
    return None

NAMES = 'Go Bella mode. Go Christian mode. Go Kevin mode. Go Julian mode. Go Jennezza mode. Go back to normal mode.'
def maybe_look(t):
    """sounds like it could be one of the modes, but the name got mangled ("vela mode", "gen as a mode", "bellomone")"""
    t = re.sub(r"[^a-z ]", '', t.lower()).strip()
    t = re.sub(r'\s+(?:please|now|bro|dog)$', '', t)
    return 0 < len(t.split()) <= 7 and look(t) is None and bool(re.search(r'(?:m[oa]+(?:de|ds?|od|at|ht|ld|ne|se|le|s|ve|te|t|e|w|wed|n)?|note)$', t))
def close_look(first, second):
    """second is what he heard when he was told the names. only believe it if it also resembles what he heard the first time"""
    import difflib
    k = look(second)
    if k is None: return False
    f = lambda s: re.sub(r'\b(?:go|bill|to|switch|please|back|into|mode)\b|[^a-z ]', '', s.lower()).replace(' ', '')
    f = lambda s, g=f: re.sub(r'm[oa][a-z]{0,3}$|note$', '', g(s)).replace('z', 's').replace('j', 'g').replace('v', 'b').replace('ph', 'f')
    name = (k or 'normal').replace('jennezza', 'jenesa')
    return difflib.SequenceMatcher(None, f(first), f(name)).ratio() >= .5

# ---------- what did he ask for? ----------
def handle(said, c, now=None):
    """a dict if Kevin can deal with it here: {'reply','mood','tile'} or {'facts','tile','reply'} (facts go to the brain, reply is the spare line)"""
    now = now or datetime.now(); raw = said.strip().rstrip('.!?'); t = digits(raw)
    k = look(said)
    if k is not None: return {'reply': LOOKS[k][1] if k else "Alright, I'm back. That's my real face, unfortunately.", 'mood': 'big_smile', 'look': k}
    # reminders
    m = re.search(r'\bremind me\b|\bset (?:a|an|another) reminder\b', t)
    if m:
        sec, when = span(t), clock_time(t, now)
        what = t[m.end():]
        what = re.sub(rf"\b(?:in|for)\s+(?:about\s+)?(?:\d+(?:\.\d+)?[- ]*{UNIT}(?:\s*(?:and|,)?\s*)?)+", ' ', what)
        what = re.sub(r"\b(?:at|for|by)\s+(?:noon|midnight|\d{1,2}(?::?[0-5]\d)?)\s*(?:a\.?m\b\.?|p\.?m\b\.?)?(?:\s*o'?clock)?", ' ', what) if when and not sec else what
        what = re.sub(r'\b(?:tomorrow|tonight|today|this (?:evening|afternoon|morning)|in the (?:morning|evening|afternoon))\b', ' ', what)
        what = re.sub(r'^[\s,]*(?:to|that|about|for)\b', '', re.sub(r'\s+', ' ', what)).strip(' ,.')
        what = re.sub(r'^(?:to|that|about)\s+', '', what)
        if not sec and not when: return {'reply': "When though? Say it again with a time, like in twenty minutes.", 'mood': 'brow_one'}
        due = now.timestamp() + sec if sec else when; what = yours(what) or 'the thing you asked about'
        add(due, what, 'reminder')
        return {'reply': f"Alright, {'in ' + nice(sec) if sec else 'at ' + at_text(due, now)}. {cap(what)}. I got you.", 'mood': 'thumbs'}
    # cancel / how long left
    if re.search(r'\b(?:cancel|stop|delete|clear|kill|remove|turn off)\b.*\b(?:timers?|reminders?|alarms?)\b', t):
        L = timers()
        if not L: return {'reply': "You don't have any timers going, dog.", 'mood': 'brow_one'}
        if len(L) == 1 or re.search(r'\b(?:all|every|timers|reminders|alarms)\b', t): keep([])
        else:
            hit = next((x for x in L if x['label'] and x['label'] in t), L[0]); drop(hit['id'])
        return {'reply': 'Done. Never happened.', 'mood': 'smirk_a'}
    if re.search(r'\b(?:how (?:much|long)|time left|check)\b.*\b(?:timers?|left|reminders?)\b|\bwhat (?:timers|reminders)\b', t) and re.search(r'timer|time left|reminder|alarm', t):
        L = timers()
        if not L: return {'reply': 'No timers going right now.', 'mood': 'brow_one'}
        x = L[0]; more = f" And {len(L) - 1} more after that." if len(L) > 1 else ''
        return {'reply': f"{cap(nice(max(1, x['due'] - now.timestamp())))} left{' on ' + x['label'] if x['label'] else ''}.{more}", 'mood': 'smile'}
    # timers and alarms
    if re.search(r'\b(?:timer|alarm|wake me)\b', t) and re.search(r'\b(?:set|start|make|give|put|wake|need|timer for|minute|hour|second|alarm for)\b', t):
        sec, when = span(t), clock_time(t, now)
        if sec or when:
            due = now.timestamp() + sec if sec else when
            m = re.search(r'\b(?:called|named|label(?:l)?ed)\s+(.+)$|\btimer\b.*\bfor (?:the |my )?([a-z][a-z ]{1,24})$|\b(?:minute|hour|second)s? (?!timer)(?:for )?(?:the |my )?([a-z]+) timer\b', t)
            lab = next((g for g in (m.groups() if m else ()) if g), '').strip()
            lab = '' if re.search(r'minute|hour|second|tomorrow|tonight|\bme\b|morning|please|\bam\b|\bpm\b', lab) else lab
            add(due, lab, 'timer'); return {'reply': f"{cap(nice(sec))}. Clock's running." if sec else f"Alright, {at_text(due, now)}. I'll yell at you.", 'mood': 'thumbs'}
        if re.search(r'\b(?:set|start)\b', t): return {'reply': 'For how long?', 'mood': 'brow_one'}
    # add to the list
    m = re.search(r"\b(?:add|put|throw)\s+(.+?)\s+(?:to|on|onto|in)\s+(?:my|the)\s+(?:to[- ]?do(?:s| list)?|list|plan)\b", raw, re.I)
    if m:
        try: add_todo(cap(m[1])); return {'reply': f"{cap(yours(m[1]))}. It's on the list.", 'mood': 'thumbs'}
        except Exception: return {'reply': "I couldn't get to your list, my bad.", 'mood': 'cringe'}
    # today's plan
    if re.search(r"\b(?:today'?s plan|plan (?:for )?(?:today|the day)|my (?:day|plan|plans|schedule|to[- ]?do(?:s| list)?)|to[- ]?do list|what do i (?:have|got|need) (?:to do )?(?:going on )?(?:for )?today|what's on (?:for )?today|(?:my|any) reminders)\b", t) and re.search(r"\b(?:what|what's|whats|how|tell|show|read|give|got|any|today)\b", t):
        L = todos(); R = [x for x in timers() if datetime.fromtimestamp(x['due']).date() == now.date() and x['label']]; w = weather(c); f = []
        f += [f"{x['label']} at {at_text(x['due'], now)}" for x in R]; f += L[:4]
        if not f: s = 'Nothing on your list. You\'re free, man.'
        else: s = f"You got {len(L) + len(R)} thing{'s' if len(L) + len(R) > 1 else ''}. " + '. '.join(cap(yours(x)) for x in f[:3]) + '.'
        if w: s += f" And it's {w['now']} and {w['w']} out."
        return {'reply': s, 'mood': 'smile'}
    # weather
    if re.search(r"\b(?:weather|forecast|temperature|how (?:hot|cold|warm) is it|is it (?:hot|cold|raining|nice|warm)(?: out| outside)?|going to rain|gonna rain|will it rain|umbrella|need a jacket)\b", t) and not re.search(r'\bin (?!the\b|a\b|an\b|\d|my\b|here\b)[a-z]{3,}', t):
        w = weather(c)
        if c.get('lat') is None: return {'reply': "I don't know where you live, dog. Put your city in the settings.", 'mood': 'eye_roll'}
        if not w: return {'reply': "I can't get the weather right now. Look out the window, dog.", 'mood': 'eye_roll'}
        tom = 'tomorrow' in t; d = w['days'][1 if tom else 0]
        if tom: s = f"Tomorrow's gonna be {d['w']}, high of {d['hi']}, low of {d['lo']}."; tile = {'i': d['i'], 'big': f"{d['hi']}°", 'small': f"tomorrow, low {d['lo']}°"}
        else: s = f"It's {w['now']} and {w['w']} right now. High of {d['hi']}, low of {d['lo']}."; tile = {'i': w['i'], 'big': f"{w['now']}°", 'small': f"high {d['hi']}°  low {d['lo']}°"}
        s += f" {d['rain']} percent chance of rain." if d['rain'] >= 20 else ''
        return {'reply': s, 'mood': 'thinking' if d['rain'] >= 50 else 'smile', 'tile': tile, 'facts': s}
    return None
