"""Build the final archive: merge comments, write posts.json, per-year markdown, and an offline index.html viewer.

Usage: python3 -I build.py POSTS_JSON COMMENTS_JSON MEDIA_DIR_LISTING OUTDIR
  POSTS_JSON     out/posts.json from parse.py
  COMMENTS_JSON  export from IndexedDB: list of {post_id, n, comments:[...]} (plus vid:* records)
  MEDIA_LISTING  text file with relative media paths present on disk (one per line)
"""
import json, sys, os, datetime, html, collections

posts = json.load(open(sys.argv[1]))
recs = json.load(open(sys.argv[2]))
media_files = set(l.strip() for l in open(sys.argv[3]) if l.strip())
out = sys.argv[4]
os.makedirs(out, exist_ok=True)

TZ = datetime.timezone(datetime.timedelta(hours=1))
def ts(t):
    return datetime.datetime.fromtimestamp(t, datetime.timezone.utc).astimezone(TZ).strftime('%Y-%m-%d %H:%M') if t else None

byid = {r['post_id']: r for r in recs if not str(r['post_id']).startswith(('__', 'vid:'))}
vidrec = {r['post_id'][4:]: r for r in recs if str(r['post_id']).startswith('vid:')}

# index media files by post id
media_by_post = collections.defaultdict(list)
for f in sorted(media_files):
    base = os.path.basename(f)
    parts = base.split('_')
    if len(parts) >= 2:
        media_by_post[parts[1]].append(f)

missing_comments = 0
for p in posts:
    r = byid.get(p['post_id'])
    cs = []
    if r:
        for c in r['comments']:
            c = dict(c)
            c['time'] = ts(c.get('created_time'))
            cs.append(c)
    elif (p.get('comment_count_fb') or 0) > 0:
        missing_comments += 1
    # thread: top-level then replies under parent
    cs.sort(key=lambda c: c.get('created_time') or 0)
    ids = {c['id'] for c in cs}
    top = [c for c in cs if not c.get('parent_id') or c['parent_id'] not in ids]
    kids = collections.defaultdict(list)
    for c in cs:
        if c.get('parent_id') in ids:
            kids[c['parent_id']].append(c)
    threaded = []
    def add(c, d):
        c['level'] = d
        threaded.append(c)
        for k in kids.get(c['id'], []):
            add(k, d + 1)
    for c in top:
        add(c, 0)
    p['comments'] = threaded
    files = media_by_post.get(p['post_id'], [])
    p['local_photos'] = [f for f in files if f.startswith('photos/')]
    p['local_videos'] = [f for f in files if f.startswith('videos/')]
    p['local_comment_media'] = [f for f in files if f.startswith('comment_media/')]
    cm = {os.path.basename(f).split('_')[2].split('.')[0]: f for f in p['local_comment_media']}
    k = 0
    for c in p['comments']:
        c['local_media'] = []
        for u in c.get('attachments') or []:
            k += 1
            if str(k) in cm:
                c['local_media'].append(cm[str(k)])
    for v in p['videos']:
        vr = vidrec.get(v['id'])
        if vr:
            v['resolution'] = f"{vr.get('w')}x{vr.get('h')}" if vr.get('w') else None

json.dump(posts, open(os.path.join(out, 'posts.json'), 'w'), ensure_ascii=False, indent=1)

# per-year markdown (good for reading and for later AI processing of campaign stories)
os.makedirs(os.path.join(out, 'text'), exist_ok=True)
by_year = collections.defaultdict(list)
for p in posts:
    by_year[(p['time'] or '????')[:4]].append(p)
for y, ps in sorted(by_year.items()):
    lines = [f'# DBG et. al — {y}', '']
    for p in ps:
        lines.append(f"## {p['time']} — {p['author']}")
        lines.append(f"<{p['url']}>")
        lines.append('')
        if p['text']:
            lines.append(p['text'])
            lines.append('')
        if p.get('shared_story') and (p['shared_story'].get('text')):
            lines.append(f"> Delat från {p['shared_story'].get('author')}: {p['shared_story']['text']}")
            lines.append('')
        for lp in p.get('link_previews') or []:
            lines.append(f"[Länk] {lp.get('title') or ''} — {lp.get('description') or ''}".strip())
        for l in p.get('links') or []:
            lines.append(f"- {l}")
        for f in p['local_photos']:
            lines.append(f"![foto](../media/{f})")
        for f in p['local_videos']:
            lines.append(f"[video](../media/{f})")
        if p['comments']:
            lines.append('')
            lines.append(f"**Kommentarer ({len(p['comments'])})**")
            for c in p['comments']:
                ind = '  ' * c.get('level', 0)
                lines.append(f"{ind}- **{c.get('author')}** ({c.get('time')}): {(c.get('text') or '').strip()}")
        lines.append('')
        lines.append('---')
        lines.append('')
    open(os.path.join(out, 'text', f'{y}.md'), 'w').write('\n'.join(lines))

# viewer data
slim = []
for p in posts:
    slim.append({k: p.get(k) for k in ('post_id', 'url', 'time', 'author', 'text', 'links', 'link_previews', 'shared_story',
                                       'reactions', 'local_photos', 'local_videos', 'comments')})
    for c in slim[-1]['comments']:
        for k in ('legacy_fbid', 'author_id', 'parent_id', 'feedback_id', 'depth', 'created_time'):
            c.pop(k, None)
open(os.path.join(out, 'data.js'), 'w').write('window.DBG=' + json.dumps(slim, ensure_ascii=False, separators=(',', ':')) + ';')

stats = {
    'posts': len(posts),
    'first': posts[0]['time'], 'last': posts[-1]['time'],
    'comments': sum(len(p['comments']) for p in posts),
    'comments_fb_count': sum((p.get('comment_count_fb') or 0) for p in posts),
    'posts_missing_comment_capture': missing_comments,
    'photos_local': sum(len(p['local_photos']) for p in posts),
    'videos_local': sum(len(p['local_videos']) for p in posts),
    'videos_total': sum(len(p['videos']) for p in posts),
    'authors': collections.Counter(p['author'] for p in posts).most_common(),
}
json.dump(stats, open(os.path.join(out, 'stats.json'), 'w'), ensure_ascii=False, indent=1)
print(json.dumps(stats, ensure_ascii=False, indent=1))
