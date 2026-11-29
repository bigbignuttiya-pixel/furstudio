// Downloads furniture photos for the inspiration gallery from the official Pixabay API
// (https://pixabay.com/api/docs/) and stores them in public/inspiration/ — Pixabay asks API users
// not to hotlink, so the site serves its own copies. Credits go to src/customer/inspiration.json.
// Usage: PIXABAY_API_KEY=xxxx node scripts/fetch-inspiration.cjs
const fs = require('fs');
const path = require('path');

const KEY = process.env.PIXABAY_API_KEY;
if (!KEY) {
  console.error('Set PIXABAY_API_KEY (free key from https://pixabay.com/api/docs/)');
  process.exit(1);
}
const PER = Number(process.env.PER_CATEGORY || 8);
// category → search words and the studio template to open with "ออกแบบตามแบบนี้"
const CATEGORIES = [
  { id: 'wardrobe', name: 'ตู้เสื้อผ้า', q: 'wardrobe closet', tpl: 'wardrobe3' },
  { id: 'builtin', name: 'บิวท์อิน', q: 'built-in wardrobe cabinets interior', tpl: 'wardrobeCorner' },
  { id: 'kitchen', name: 'ตู้ครัว', q: 'kitchen cabinets', tpl: 'kitchenBase' },
  { id: 'cabinet', name: 'ตู้ / ชั้นวาง', q: 'bookshelf shelves wooden', tpl: 'bookshelf' },
  { id: 'tv', name: 'ตู้ทีวี / ไซด์บอร์ด', q: 'sideboard tv cabinet', tpl: 'sideboard' },
  { id: 'bed', name: 'เตียง', q: 'bed bedroom', tpl: 'bed6' },
  { id: 'chair', name: 'เก้าอี้', q: 'wooden chair', tpl: 'chair' },
  { id: 'table', name: 'โต๊ะ', q: 'wooden table', tpl: 'dining' },
  { id: 'desk', name: 'โต๊ะทำงาน', q: 'desk home office', tpl: 'desk' },
];
const OUT = path.join(__dirname, '..', 'public', 'inspiration');
const DATA = path.join(__dirname, '..', 'src', 'customer', 'inspiration.json');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const items = [];
  for (const c of CATEGORIES) {
    const url = `https://pixabay.com/api/?key=${encodeURIComponent(KEY)}&q=${encodeURIComponent(c.q)}&image_type=photo&orientation=horizontal&safesearch=true&order=popular&per_page=${Math.max(3, PER * 2)}&min_width=1200`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${c.id}: HTTP ${res.status} ${await res.text()}`);
    const { hits } = await res.json();
    let n = 0;
    for (const h of hits) {
      if (n >= PER) break;
      const file = `${c.id}-${h.id}.jpg`;
      const img = await fetch(h.largeImageURL || h.webformatURL);
      if (!img.ok) continue;
      fs.writeFileSync(path.join(OUT, file), Buffer.from(await img.arrayBuffer()));
      items.push({ id: `px-${h.id}`, cat: c.id, img: `/inspiration/${file}`, w: h.imageWidth, h: h.imageHeight, tags: h.tags, user: h.user, page: h.pageURL, tpl: c.tpl });
      n += 1;
      console.log(c.id, h.id, h.user);
    }
  }
  fs.writeFileSync(DATA, JSON.stringify({ source: 'Pixabay', fetchedAt: new Date().toISOString(), categories: CATEGORIES.map(({ id, name, tpl }) => ({ id, name, tpl })), items }, null, 1));
  console.log(`saved ${items.length} photos`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
