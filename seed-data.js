// Starter products for the store. Edit this list, then run: npm run db:reset
// "display" holds the options used to draw each product picture on the site.

const SIZES = {
  shirts: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
  pants: ['28', '30', '32', '34', '36'],
  hoodies: ['S', 'M', 'L', 'XL', 'XXL'],
};

// [size name, display order]
const ALL_SIZES = [
  ['XS', 1], ['S', 2], ['M', 3], ['L', 4], ['XL', 5], ['XXL', 6],
  ['28', 20], ['30', 21], ['32', 22], ['34', 23], ['36', 24],
];

const CATEGORIES = [
  ['Hoodies', 'hoodies', 1],
  ['Shirts', 'shirts', 2],
  ['Pants', 'pants', 3],
];

// out = sizes that start with zero stock
const PRODUCTS = [
  { c: 'hoodies', n: 'OG Campus Hoodie', p: 2299, m: 2799, featured: true, out: [], stock: 25,
    d: 'Our signature heavyweight pullover in washed olive, with an arched varsity print on the chest. Relaxed fit for an easy college look.',
    display: { v: 'Olive', col: '#66724f', text: 'OG', tc: '#1d2540', back: 'ORIGINAL', t: 'Signature' } },
  { c: 'hoodies', n: 'OG Varsity Hoodie', p: 2299, out: ['S'], stock: 25,
    d: 'Deep navy fleece with a bone varsity arch. Brushed inside, soft and warm.',
    display: { v: 'Navy', col: '#26324f', text: 'OG', tc: '#f2eee6', t: 'New' } },
  { c: 'hoodies', n: 'Storm Heavy Hoodie', p: 2199, out: [], stock: 25,
    d: 'A clean, logo-free charcoal hoodie in 400 GSM fleece. Goes with everything.',
    display: { v: 'Charcoal', col: '#3a3a3c' } },
  { c: 'hoodies', n: 'Sand Oversized Hoodie', p: 1999, out: ['XXL'], stock: 25,
    d: 'Dropped shoulders and a roomy body in a warm sand shade.',
    display: { v: 'Sand', col: '#cbb48e' } },
  { c: 'hoodies', n: 'Grey Marl Campus Hoodie', p: 2099, m: 2499, out: [], stock: 25,
    d: 'Classic grey marl with a red varsity arch. A gym-to-street staple.',
    display: { v: 'Grey', col: '#9a9c98', text: 'OG', tc: '#b8322a' } },
  { c: 'shirts', n: 'Classic Linen Shirt', p: 1299, m: 1799, out: ['XS'], stock: 30,
    d: 'Breathable pure linen with a soft collar. Made for Indian summers.',
    display: { v: 'White', col: '#faf8f3', t: 'Bestseller' } },
  { c: 'shirts', n: 'Statement Party Shirt', p: 1499, out: [], stock: 30,
    d: 'A rich red cotton shirt with a sharp collar for nights out.',
    display: { v: 'Red', col: '#b8322a' } },
  { c: 'shirts', n: 'Washed Denim Shirt', p: 1599, m: 1999, out: ['XXL'], stock: 30,
    d: 'Mid-wash denim that gets better with every wear.',
    display: { v: 'Blue', col: '#4a6b9c' } },
  { c: 'shirts', n: 'Mandarin Collar Shirt', p: 1699, out: ['S'], stock: 30,
    d: 'Clean band collar in crisp black cotton. Smart without trying.',
    display: { v: 'Black', col: '#2a2a2c', collar: 'mandarin', pocket: false, t: 'New' } },
  { c: 'shirts', n: 'Half Sleeve Resort Shirt', p: 1199, out: [], stock: 30,
    d: 'Light, airy half sleeves in a cool sky blue.',
    display: { v: 'Sky', col: '#9db8d6', sleeve: 'half' } },
  { c: 'pants', n: 'Utility Cargo Pants', p: 1899, m: 2399, out: ['28'], stock: 20,
    d: 'Side cargo pockets, tapered leg and a tough cotton twill.',
    display: { v: 'Black', col: '#2e2e30', cargo: true, t: 'Bestseller' } },
  { c: 'pants', n: 'Slim Chinos', p: 1499, out: [], stock: 20,
    d: 'Stretch cotton chinos with a slim, tidy fit.',
    display: { v: 'Beige', col: '#d6c3a0', fit: 'slim' } },
  { c: 'pants', n: 'Formal Trousers', p: 1799, out: ['36'], stock: 20,
    d: 'Pressed front crease and a soft waistband for long days.',
    display: { v: 'Navy', col: '#26324f' } },
  { c: 'pants', n: 'Olive Ankle Pants', p: 1399, m: 1699, out: [], stock: 20,
    d: 'Cropped at the ankle for sneakers and loafers.',
    display: { v: 'Olive', col: '#66724f', len: 'ankle', fit: 'slim' } },
];

module.exports = { SIZES, ALL_SIZES, CATEGORIES, PRODUCTS };
