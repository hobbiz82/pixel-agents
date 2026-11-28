import fs from 'node:fs';
const [tpl, out, A] = process.argv.slice(2);
const F = `${A}/furniture`;
const map = {
  char0: `${A}/characters/char_0.png`,
  char1: `${A}/characters/char_1.png`,
  char2: `${A}/characters/char_2.png`,
  char3: `${A}/characters/char_3.png`,
  char4: `${A}/characters/char_4.png`,
  char5: `${A}/characters/char_5.png`,
  desk: `${F}/DESK/DESK_FRONT.png`,
  pcOn: `${F}/PC/PC_FRONT_ON_1.png`,
  pcOff: `${F}/PC/PC_FRONT_OFF.png`,
  chairBack: `${F}/WOODEN_CHAIR/WOODEN_CHAIR_BACK.png`,
  plant: `${F}/PLANT/PLANT.png`,
  largePlant: `${F}/LARGE_PLANT/LARGE_PLANT.png`,
  bookshelf: `${F}/BOOKSHELF/BOOKSHELF.png`,
  whiteboard: `${F}/WHITEBOARD/WHITEBOARD.png`,
};
const assets = Object.fromEntries(
  Object.entries(map).map(([k, p]) => [
    k,
    'data:image/png;base64,' + fs.readFileSync(p).toString('base64'),
  ]),
);
const font = 'data:font/ttf;base64,' + fs.readFileSync(process.argv[5]).toString('base64');
fs.writeFileSync(
  out,
  fs
    .readFileSync(tpl, 'utf8')
    .replace('__ASSETS__', JSON.stringify(assets))
    .replace('__PIXELFONT__', font),
);
console.log('wrote', out, fs.statSync(out).size, 'bytes');
