// Starter products for the store. They are added once, the first time the server starts.
// After that, use the admin page (/admin) to change products, prices, stock and photos.
// Photos are in the img folder. They are free stock photos (see img/CREDITS.txt):
// replace them with photos of your own clothes before you sell.

const LETTERS = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const WAIST = ['28', '30', '32', '34', '36'];

// Sizes offered in each category
const SIZES = {
  tshirts: LETTERS,
  hoodies: ['S', 'M', 'L', 'XL', 'XXL'],
  sweaters: ['S', 'M', 'L', 'XL', 'XXL'],
  shirts: LETTERS,
  jackets: ['S', 'M', 'L', 'XL', 'XXL'],
  denim: WAIST,
  pants: WAIST,
  women: ['XS', 'S', 'M', 'L', 'XL'],
  activewear: ['XS', 'S', 'M', 'L', 'XL'],
  socks: ['Free Size'],
};

// [size name, display order]
const ALL_SIZES = [
  ['XS', 1], ['S', 2], ['M', 3], ['L', 4], ['XL', 5], ['XXL', 6], ['Free Size', 7],
  ['28', 20], ['30', 21], ['32', 22], ['34', 23], ['36', 24],
];

// [name, slug, display order]
const CATEGORIES = [
  ['T-Shirts', 'tshirts', 1],
  ['Hoodies', 'hoodies', 2],
  ['Shirts', 'shirts', 3],
  ['Jackets', 'jackets', 4],
  ['Denim', 'denim', 5],
  ['Sweaters', 'sweaters', 6],
  ['Pants', 'pants', 7],
  ['Women', 'women', 8],
  ['Activewear', 'activewear', 9],
  ['Socks', 'socks', 10],
];

// c category, n name, p price, m old price (optional), v colour name, col colour,
// t label (optional), photos from the img folder, out = sizes that start with no stock
const PRODUCTS = [
  { c: 'tshirts', n: 'Everyday Tee Blue', p: 599, v: 'Heather Blue', col: '#4f6488', featured: true, stock: 40, photos: ['tee-blue-1'], d: 'A plain crew neck tee in heather blue. Easy to wear with jeans or joggers.' },
  { c: 'tshirts', n: 'Everyday Tee Red', p: 599, v: 'Red', col: '#d8130e', stock: 40, photos: ['tee-red-1'], d: 'A bright red crew neck tee with a clean, logo-free front.' },
  { c: 'tshirts', n: 'Everyday Tee Green', p: 599, v: 'Heather Green', col: '#5c8463', stock: 40, photos: ['tee-green-1'], d: 'A crew neck tee in soft heather green.' },
  { c: 'tshirts', n: 'Everyday Tee Slate', p: 599, v: 'Slate', col: '#5a6d6d', stock: 40, out: ['XXL'], photos: ['tee-slate-1'], d: 'A crew neck tee in a cool slate shade.' },
  { c: 'tshirts', n: 'Relaxed Tee Sand', p: 699, v: 'Sand', col: '#e3d3c1', t: 'New', stock: 30, photos: ['tee-beige-1'], d: 'A relaxed fit tee in warm sand with a neat ribbed neck.' },
  { c: 'tshirts', n: 'Pocket Tee Navy', p: 749, v: 'Navy', col: '#141d30', stock: 30, photos: ['tee-navy-1'], d: 'A loose navy tee with a chest pocket and sleeves you can roll.' },
  { c: 'tshirts', n: 'Fitted Tee Black', p: 649, v: 'Black', col: '#121318', stock: 30, photos: ['tee-black-1'], d: 'A close-fitting black tee with short sleeves and a curved hem.' },
  { c: 'tshirts', n: 'Fitted Tee White', p: 649, v: 'White', col: '#f1eef0', stock: 30, out: ['XS'], photos: ['tee-white-1'], d: 'A close-fitting white tee with a curved hem. Goes with everything.' },

  { c: 'hoodies', n: 'Studio Hoodie Grey', p: 1999, v: 'Grey Marl', col: '#c4c7cd', featured: true, stock: 25, photos: ['hoodie-grey-1', 'hoodie-grey-2', 'hoodie-grey-3'], d: 'A roomy grey marl hoodie with a deep hood and a front pocket. Pair it with the matching joggers.' },
  { c: 'hoodies', n: 'Oversized Hoodie Taupe', p: 2199, v: 'Taupe', col: '#9a8b7c', t: 'New', featured: true, stock: 25, photos: ['hoodie-taupe-1', 'hoodie-taupe-2'], d: 'An oversized hoodie in washed taupe with snap details at the neck.' },
  { c: 'hoodies', n: 'Drawcord Hoodie Black', p: 1899, v: 'Black', col: '#14181f', stock: 25, out: ['S'], photos: ['hoodie-black-1'], d: 'A classic black pullover hoodie with a contrast white drawcord.' },

  { c: 'shirts', n: 'Button-Up Shirt Lilac', p: 1499, v: 'Lilac', col: '#dccbe2', featured: true, stock: 30, photos: ['shirt-lilac-1'], d: 'A light lilac button-up that works for the office and the evening.' },
  { c: 'shirts', n: 'Popover Shirt Green', p: 1399, v: 'Olive Green', col: '#55683f', stock: 30, photos: ['shirt-green-1'], d: 'A loose popover shirt with an open neck and short sleeves.' },
  { c: 'shirts', n: 'Utility Shirt White', p: 1599, v: 'White', col: '#f3f3f5', t: 'New', stock: 30, photos: ['shirt-white-1'], d: 'A crisp white shirt with two chest pockets and roll-up sleeves.' },

  { c: 'jackets', n: 'Leather-Look Jacket', p: 3999, v: 'Black', col: '#15171c', featured: true, stock: 15, photos: ['jacket-leather-1', 'jacket-leather-2'], d: 'A long black jacket with a smooth leather look and wide lapels.' },
  { c: 'jackets', n: 'Longline Overcoat Oat', p: 3499, v: 'Oat', col: '#b9ab8f', featured: true, stock: 15, photos: ['jacket-linen-1'], d: 'A relaxed longline overcoat in a textured oat weave with patch pockets.' },
  { c: 'jackets', n: 'Denim Jacket Blue', p: 2499, v: 'Mid Blue', col: '#3f6796', stock: 20, photos: ['jacket-denim-1'], d: 'A roomy mid-blue denim jacket with chest pockets.' },
  { c: 'jackets', n: 'Tweed-Look Coat', p: 4299, v: 'Forest Mix', col: '#4b5a48', stock: 10, photos: ['jacket-tweed-1'], d: 'A green coat with flecks of red and gold and a wide collar.' },
  { c: 'jackets', n: 'Formal Waistcoat Grey', p: 1999, v: 'Grey', col: '#7b7f82', stock: 15, photos: ['waistcoat-grey-1'], d: 'A smart grey waistcoat with a four-button front. Jacket and tie not included.' },

  { c: 'denim', n: 'Slim Jeans Indigo', p: 1799, v: 'Dark Indigo', col: '#16294a', stock: 25, photos: ['jeans-indigo-1', 'denim-stack-1'], d: 'Dark indigo jeans with a slim leg and contrast stitching. Belt not included.' },
  { c: 'denim', n: 'High-Rise Jeans Washed Blue', p: 1899, v: 'Washed Blue', col: '#476a7c', t: 'New', stock: 25, out: ['36'], photos: ['jeans-highrise-1', 'denim-stack-1'], d: 'High-rise jeans in a washed blue with a relaxed leg. Belt not included.' },
  { c: 'denim', n: 'Frayed Denim Shorts', p: 1199, v: 'Mid Blue', col: '#3c5f82', stock: 25, photos: ['shorts-denim-1'], d: 'Short denim shorts with a frayed hem.' },

  { c: 'sweaters', n: 'Ribbed Knit Cream', p: 1799, v: 'Cream', col: '#dcd1c3', t: 'New', featured: true, stock: 20, photos: ['knit-cream-1'], d: 'A soft-looking cream knit with a high neck and wide sleeves.' },
  { c: 'sweaters', n: 'Crew Sweatshirt Grey', p: 1399, v: 'Grey', col: '#8b9298', stock: 25, photos: ['sweat-grey-1'], d: 'A plain grey crew neck sweatshirt with ribbed cuffs and hem.' },

  { c: 'pants', n: 'Studio Joggers Grey', p: 1499, v: 'Grey Marl', col: '#c4c7cd', stock: 20, photos: ['hoodie-grey-3'], d: 'Grey marl joggers with a relaxed leg. Made to match the Studio Hoodie, which is sold separately.' },
  { c: 'pants', n: 'Tie-Waist Trousers Olive', p: 1699, v: 'Olive', col: '#6a6651', stock: 20, out: ['28'], photos: ['pants-olive-1'], d: 'Olive trousers with a high waist and a fabric tie belt.' },

  { c: 'women', n: 'Floral Co-ord Set', p: 2299, v: 'Black Floral', col: '#17181d', t: 'New', featured: true, stock: 15, photos: ['women-floral-1'], d: 'A matching top and long wrap skirt in a small floral print.' },
  { c: 'women', n: 'Wrap Blazer Crimson', p: 2799, v: 'Crimson', col: '#a80f35', stock: 15, photos: ['women-blazer-1'], d: 'A bold crimson blazer with a wrap front.' },
  { c: 'women', n: 'Floral Cami Top Pink', p: 899, v: 'Pink Floral', col: '#e01668', stock: 20, photos: ['women-cami-1'], d: 'A bright pink strappy top with a floral print and a gathered hem.' },

  { c: 'activewear', n: 'Graphic Leggings', p: 1299, v: 'Black and White', col: '#1c2027', stock: 25, photos: ['active-print-1', 'active-print-2'], d: 'High-waist leggings with a black and white graphic print.' },
  { c: 'activewear', n: 'High-Waist Leggings Navy', p: 1199, v: 'Navy', col: '#101d38', stock: 25, photos: ['active-navy-1'], d: 'Plain navy leggings with a wide, high waistband.' },

  { c: 'socks', n: 'Geometric Socks', p: 249, v: 'Multicolour', col: '#2b9c9c', stock: 60, photos: ['socks-geo-1'], d: 'Bright ankle socks with a triangle print. One pair.' },
  { c: 'socks', n: 'Striped Cat Socks', p: 249, v: 'Aqua Stripe', col: '#9fd3d2', t: 'New', stock: 60, photos: ['socks-cat-1'], d: 'Striped socks with a cat face on the toes. One pair.' },
];

// The drawn products from version 1. On an existing store they are hidden, not deleted.
const OLD_SLUGS = [
  'og-campus-hoodie', 'og-varsity-hoodie', 'storm-heavy-hoodie', 'sand-oversized-hoodie', 'grey-marl-campus-hoodie',
  'classic-linen-shirt', 'statement-party-shirt', 'washed-denim-shirt', 'mandarin-collar-shirt', 'half-sleeve-resort-shirt',
  'utility-cargo-pants', 'slim-chinos', 'formal-trousers', 'olive-ankle-pants',
];

module.exports = { SIZES, ALL_SIZES, CATEGORIES, PRODUCTS, OLD_SLUGS };
