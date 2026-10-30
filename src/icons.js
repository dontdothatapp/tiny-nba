import { pixelCanvas } from './voxel.js';

// 12x12 pixel icons for reel symbols and bonuses, as data URLs.
const C = {
  K: '#4a3020',
  W: '#ffffff',
  P: '#ffb3c6',
  p: '#e07a95',
  Y: '#ffd23f',
  y: '#e0a000',
  O: '#ff9a3d',
  o: '#d9701e',
  G: '#7ccf6a',
  g: '#4f9a43',
  B: '#8fcff0',
  b: '#4a8fc4',
  R: '#ff5a5a',
  r: '#c23b3b',
  N: '#b07548',
  n: '#6b4423',
  S: '#c9c9d6',
  s: '#8a8aa0',
  L: '#c9a7ff',
  l: '#8f6bd1',
  C: '#fff3d6',
  D: '#2b2230',
  E: '#7a7290',
  F: '#a0784a',
  T: '#ffb02e',
  U: '#fff1a8',
  V: '#ff5a2e',
};

const MAPS = {
  star: ['.....YY.....', '.....YY.....', '....YUYY....', 'YYYYYUYYYYYY', '.YYYYYYYYYy.', '..YYYYYYYy..', '...YYYYYY...', '...YYYYYYy..', '..YYYy.YYYy.', '..YYy...YYy.', '.YYy.....Yy.', '............'],
  bell: ['.....yy.....', '....yYYy....', '...yYYYYy...', '..yYYUYYYy..', '..yYUYYYYy..', '..yYYYYYYy..', '.yYYYYYYYYy.', '.yYYYYYYYoy.', 'yYYYYYYYYYoy', 'yyyyyyyyyyyy', '....ynny....', '.....yy.....'],
  bomb: ['........FT..', '.......F.TT.', '......F..T..', '....DDDD....', '..DDDDDDDD..', '.DDEDDDDDDD.', '.DEDDDDDDDD.', '.DDDDDDDDDD.', '.DDDDDDDDDD.', '..DDDDDDDD..', '...DDDDDD...', '............'],
  flame: ['.....V......', '....VV......', '....VTV..V..', '...VTTV.VV..', '..VTTTTVVV..', '..VTTUTTTV..', '.VTTUUUTTV..', '.VTUUUUUTTV.', '.VTUUUUUUTV.', '.VTTUUUUTTV.', '..VTTTTTTV..', '...VVVVVV...'],
  leaf: ['............', '..GGG..GGG..', '.GGGGGGGGGG.', '.GGGgGGgGGG.', '..GGGgGgGG..', '....GgGg....', '..GGGgGgGG..', '.GGGgGGgGGG.', '.GGGGGGGGGG.', '..GGG.gGGG..', '......g.....', '.....g......'],
  pig: ['..P......P..', '.PPP....PPP.', '.PPPPPPPPPP.', 'PPPPPPPPPPPP', 'PPKPPPPPPKPP', 'PPPPPPPPPPPP', 'PPPPppppPPPP', 'PPPpKppKpPPP', 'PPPPppppPPPP', '.PPPPPPPPPP.', '..PPPPPPPP..', '............'],
  whale: ['............', '.........B.B', '..........B.', '...bbbbbb.B.', '..bBBBBBBbB.', '.bBBBBBBBBb.', '.bBKBBBBBBb.', '.bBBBBBBBBb.', '.bWWWWWWWb..', '..bWWWWWb...', '...bbbbb....', '............'],
  snail: ['............', '.....nnnn...', '....nNNNNn..', '...nNnnnNNn.', '...nNnNnNNn.', '...nNnnNNNn.', '.G..nNNNNn..', 'GKG..nnnn...', 'GGGGGGGGGGG.', '.GGGGGGGGGG.', '............', '............'],
  clover: ['............', '..GGG..GGG..', '.GGGGGGGGGG.', '.GGGgGGgGGG.', '..GGGgGgGG..', '....GgGg....', '..GGGgGgGG..', '.GGGgGGgGGG.', '.GGGGGGGGGG.', '..GGG.gGGG..', '......g.....', '.....g......'],
  snowball: ['....bbbb....', '..bbWWWWbb..', '.bWWWWWWWWb.', '.bWWWWWWWBb.', 'bWWWWWWWWWBb', 'bWWWWWWWWWBb', 'bWWWWWWWWBBb', 'bWWWWWWWWBBb', '.bWWWWWWBBb.', '.bBWWWBBBBb.', '..bbBBBBbb..', '....bbbb....'],
  dog: ['............', '.nn......nn.', 'nNNNNNNNNNNn', 'nNNNNNNNNNNn', 'nnNKNNNNKNnn', 'nnNNNNNNNNnn', '.nNNNCCNNNn.', '..NNCKKCNN..', '..NNCCCCNN..', '...NNPPNN...', '....NPPN....', '............'],
  rocket: ['.....RR.....', '....RWWR....', '....WWWW....', '....WBBW....', '....WBBW....', '....WWWW....', '...RWWWWR...', '..RRWWWWRR..', '..R.WWWW.R..', '....OYYO....', '.....OO.....', '.....Y......'],
  hoop: ['............', '..yyyyyyyy..', '.yYYYYYYYYy.', 'yY........Yy', '.yYYYYYYYYy.', '..yWyWyWyy..', '...WyWyWy...', '...yWyWyW...', '....WyWy....', '....yWyW....', '.....WW.....', '............'],
  sparkle: ['.....Y......', '.....Y......', '....YWY.....', 'YYYYWWWYYYY.', '....YWY.....', '.....Y...L..', '.....Y..LWL.', '.........L..', '..B.........', '.BWB........', '..B.........', '............'],
  fox: ['.o........o.', '.oO......Oo.', '.oOO....OOo.', '.oOOOOOOOOo.', 'oOOOOOOOOOOo', 'oOKOOOOOOKOo', 'oOOOOOOOOOOo', '.oWWOOOOWWo.', '..oWWKKWWo..', '...oWWWWo...', '....oooo....', '............'],
  glove: ['..s.s.s.....', '.sWsWsWs....', '.sWsWsWs....', '.sWWWWWs.s..', '.sWWWWWWsWs.', '.sWWWWWWWWs.', '.sWWWWWWWs..', '..sWWWWWs...', '..sWWWWWs...', '..RRRRRRR...', '..rrrrrrr...', '............'],
  shoe: ['............', '............', '...RRR......', '...RWR......', '...RRRR.....', '...RRRRRR...', '..RRRRRRRRR.', '.RRRRRRRRRRR', '.WWWWWWWWWWW', '..KK.KK.KK..', '............', '............'],
};

function drawBall({ px }) {
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 12; x++) {
      const d = Math.hypot(x - 5.5, y - 5.5);
      if (d > 5.6) continue;
      let col = d > 4.7 ? '#8a3d10' : '#f28a2e';
      if (d <= 4.7 && (Math.abs(x - 5.5) < 0.6 || Math.abs(y - 5.5) < 0.6 || Math.abs(d - 3.6) < 0.45)) col = '#6b2c0c';
      if (x === 3 && y === 3) col = '#ffc27a';
      px(x, y, col);
    }
  }
}

const cache = {};
export function iconURL(name) {
  if (cache[name]) return cache[name];
  const c = pixelCanvas(12, 12, (g) => {
    if (name === 'ball') return drawBall(g);
    (MAPS[name] || MAPS.star).forEach((row, y) => [...row].forEach((ch, x) => ch !== '.' && g.px(x, y, C[ch])));
  });
  cache[name] = c.toDataURL();
  return cache[name];
}
