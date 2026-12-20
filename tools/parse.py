"""Parse raw captured Facebook GraphQL (jsonl) into a clean posts archive.

Usage: python3 -I parse.py OUTDIR RAWFILE [RAWFILE ...]
Writes OUTDIR/posts.json, OUTDIR/media_index.json, OUTDIR/stats.txt
"""
import json, sys, re, os, datetime

def iter_objs(path):
    for line in open(path, encoding='utf-8'):
        line = line.strip()
        if not line:
            continue
        rec = json.loads(line)
        if 'init' in rec:
            texts = rec['init']
        elif 'comments' in rec:          # comment-pass records
            texts = [rec['t']]
        else:
            texts = [rec.get('t', '')]
        for t in texts:
            if isinstance(t, str) and t.strip().startswith('{'):
                # initial page scripts are single JSON docs; GraphQL is newline-delimited
                for l in t.split('\n'):
                    l = l.strip()
                    if l:
                        try:
                            yield json.loads(l)
                        except Exception:
                            pass

def walk(o, fn):
    stack = [o]
    while stack:
        x = stack.pop()
        if isinstance(x, dict):
            fn(x)
            stack.extend(x.values())
        elif isinstance(x, list):
            stack.extend(x)

def first(o, key):
    found = []
    def f(d):
        if not found and key in d and d[key] not in (None, '', []):
            found.append(d[key])
    walk(o, f)
    return found[0] if found else None

def ts(t):
    return datetime.datetime.fromtimestamp(t, datetime.timezone.utc).astimezone(
        datetime.timezone(datetime.timedelta(hours=1))).strftime('%Y-%m-%d %H:%M') if t else None

def story_message(s):
    cs = s.get('comet_sections') or {}
    try:
        return cs['content']['story']['message']['text']
    except Exception:
        pass
    m = s.get('message')
    if isinstance(m, dict) and m.get('text'):
        return m['text']
    return ''

def collect_media(s):
    photos, videos, links = {}, {}, []
    def f(d):
        tn = d.get('__typename')
        if tn == 'Photo' and d.get('id'):
            img = None
            for k in ('viewer_image', 'image', 'photo_image', 'large_share_image', 'previewImage'):
                v = d.get(k)
                if isinstance(v, dict) and v.get('uri'):
                    cand = (v.get('width') or 0, v['uri'])
                    if img is None or cand[0] > img[0]:
                        img = cand
            p = photos.setdefault(d['id'], {'id': d['id']})
            if img and (not p.get('uri') or img[0] >= p.get('w', 0)):
                p['uri'] = img[1]; p['w'] = img[0]
            if d.get('url'):
                p['page'] = d['url']
            if (d.get('accessibility_caption')):
                p['alt'] = d['accessibility_caption']
        elif tn == 'Video' and d.get('id'):
            v = videos.setdefault(d['id'], {'id': d['id']})
            for k in ('browser_native_hd_url', 'browser_native_sd_url', 'playable_url_quality_hd', 'playable_url'):
                if d.get(k):
                    v.setdefault('src', d[k])
            for k in ('permalink_url', 'url'):
                if d.get(k):
                    v.setdefault('page', d[k])
            if d.get('length_in_second'):
                v['seconds'] = d['length_in_second']
            img = d.get('preferred_thumbnail', {}).get('image', {}).get('uri') if isinstance(d.get('preferred_thumbnail'), dict) else None
            img = img or (d.get('image') or {}).get('uri') if isinstance(d.get('image'), dict) else img
            if img:
                v.setdefault('thumb', img)
        elif tn == 'ExternalWebLink' and d.get('url'):
            links.append(d['url'])
    for a in (s.get('attachments') or []):
        walk(a, f)
    # attached (shared) story
    cnt = None
    def g(d):
        nonlocal cnt
        sub = d.get('all_subattachments')
        if isinstance(sub, dict) and sub.get('count'):
            cnt = max(cnt or 0, sub['count'])
    walk(s.get('attachments') or [], g)
    return list(photos.values()), list(videos.values()), sorted(set(links)), cnt

def link_preview(s):
    out = []
    def f(d):
        if d.get('__typename') == 'StoryAttachment':
            title = (d.get('title_with_entities') or {}).get('text') if isinstance(d.get('title_with_entities'), dict) else None
            desc = (d.get('description') or {}).get('text') if isinstance(d.get('description'), dict) else None
            src = (d.get('source') or {}).get('text') if isinstance(d.get('source'), dict) else None
            if title or desc:
                out.append({'title': title, 'description': desc, 'source': src})
    walk(s.get('attachments') or [], f)
    return out

def parse_comment(c):
    author = c.get('author') or {}
    body = (c.get('body') or c.get('preferred_body') or {}) or {}
    att = []
    def f(d):
        if d.get('__typename') in ('Photo', 'Sticker', 'GenericAttachmentMedia', 'Video'):
            img = None
            for k in ('image', 'photo_image', 'viewer_image'):
                v = d.get(k)
                if isinstance(v, dict) and v.get('uri'):
                    img = v['uri']; break
            if img:
                att.append({'type': d['__typename'], 'id': d.get('id'), 'uri': img})
    walk(c.get('attachments') or [], f)
    return {
        'id': c.get('id'),
        'legacy_fbid': c.get('legacy_fbid'),
        'author': author.get('name'),
        'author_id': author.get('id'),
        'time': ts(c.get('created_time')),
        'created_time': c.get('created_time'),
        'text': body.get('text') if isinstance(body, dict) else None,
        'attachments': att,
        'depth': c.get('depth'),
        'parent_id': (c.get('comment_parent') or {}).get('id') if isinstance(c.get('comment_parent'), dict) else None,
        'feedback_id': (c.get('feedback') or {}).get('id') if isinstance(c.get('feedback'), dict) else None,
        'reactions': first(c.get('feedback') or {}, 'reaction_count'),
    }

def main():
    outdir = sys.argv[1]
    files = sys.argv[2:]
    os.makedirs(outdir, exist_ok=True)
    stories = {}
    comments = {}   # comment id -> parsed
    comment_post = {}  # comment id -> post feedback id / post id
    feedback_to_post = {}

    def grab(d):
        if d.get('__typename') == 'Story' and d.get('post_id') and 'comet_sections' in d:
            pid = d['post_id']
            cur = stories.get(pid)
            if cur is None or len(json.dumps(d)) > len(json.dumps(cur)):
                stories[pid] = d
        if d.get('__typename') == 'Comment' and d.get('id') and (d.get('body') is not None or d.get('author')):
            pc = parse_comment(d)
            old = comments.get(d['id'])
            if not old or (pc['text'] and not old.get('text')):
                comments[d['id']] = pc
            url = (d.get('url') or (d.get('feedback') or {}).get('url') or '')
            m = re.search(r'/(?:posts|permalink)/(\d+)', url)
            if m:
                comment_post[d['id']] = m.group(1)

    for f in files:
        for o in iter_objs(f):
            walk(o, grab)

    posts = []
    for pid, s in stories.items():
        t = first(s, 'creation_time')
        actors = s.get('actors') or first(s, 'actors') or []
        photos, videos, links, album_count = collect_media(s)
        # shared story text
        shared = None
        att_story = first(s.get('comet_sections') or {}, 'attached_story')
        if isinstance(att_story, dict):
            shared = {'author': ((att_story.get('actors') or [{}])[0]).get('name'), 'text': first(att_story, 'text')}
        posts.append({
            'post_id': pid,
            'url': f'https://www.facebook.com/groups/136849509700602/posts/{pid}/',
            'created_time': t,
            'time': ts(t),
            'author': (actors[0] if actors else {}).get('name'),
            'author_id': (actors[0] if actors else {}).get('id'),
            'text': story_message(s),
            'photos': photos,
            'album_count': album_count,
            'videos': videos,
            'links': links,
            'link_previews': link_preview(s),
            'shared_story': shared,
            'reactions': first(s.get('comet_sections', {}).get('feedback') or {}, 'reaction_count'),
            'comment_count_fb': first(s.get('comet_sections', {}).get('feedback') or {}, 'total_count'),
            'comments': [],
        })
    posts.sort(key=lambda p: p['created_time'] or 0)
    byid = {p['post_id']: p for p in posts}
    orphan = 0
    for cid, c in comments.items():
        pid = comment_post.get(cid)
        if pid in byid:
            byid[pid]['comments'].append(c)
        else:
            orphan += 1
    for p in posts:
        p['comments'].sort(key=lambda c: c['created_time'] or 0)
    json.dump(posts, open(os.path.join(outdir, 'posts.json'), 'w'), ensure_ascii=False, indent=1)

    nph = sum(len(p['photos']) for p in posts)
    nvid = sum(len(p['videos']) for p in posts)
    ncom = sum(len(p['comments']) for p in posts)
    years = {}
    for p in posts:
        y = (p['time'] or '????')[:4]
        years[y] = years.get(y, 0) + 1
    stats = (f"posts: {len(posts)}\nfirst: {posts[0]['time'] if posts else None}\nlast: {posts[-1]['time'] if posts else None}\n"
             f"photos (seen in feed): {nph}\nvideos: {nvid}\ncomments captured: {ncom} (orphans {orphan})\n"
             f"comments per FB counts: {sum((p['comment_count_fb'] or 0) for p in posts)}\n"
             f"albums with more photos than shown: {sum(1 for p in posts if p['album_count'] and p['album_count'] > len(p['photos']))}\n"
             f"posts per year: {dict(sorted(years.items()))}\n")
    open(os.path.join(outdir, 'stats.txt'), 'w').write(stats)
    print(stats)

if __name__ == '__main__':
    main()
