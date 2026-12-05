import sys, json, pypdf
src, j = sys.argv[1], json.load(open(sys.argv[2])); ol = j['outline']; ids = {v: i for i, v in enumerate(j['ids'])}
r = pypdf.PdfReader(src); w = pypdf.PdfWriter(clone_from=r)
nd = r.named_destinations
def pg(id): return ids[id]
for item in ol:
    t, id = item[0], item[1]
    parent = w.add_outline_item(t, pg(id))
    for ct, cid in (item[2] if len(item) > 2 else []):
        w.add_outline_item(ct, pg(cid), parent=parent)
w.page_mode = "/UseOutlines"
w.write(src); print('outline', len(ol), 'top-level entries')
