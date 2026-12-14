// Key by owner, not camera. The living-room floor, for example, is also
// visible in the kitchen. Reuse an actual SKU only when it is the base finish.
const catalogue = {
  'sala/floor-dry': 'junia-nat340',
  'sala/interior-door': 'porta-lisa-carvalho',
  'cozinha/handle': 'kitchen-85470477',
  'wc-servico/floor-wet': 'urban-bege-60',
  'suite/floor-dry': 'junia-nat340',
};

// For finishes built into the photography there is no verified supplier
// reference. Show a detail of the actual panorama (centre and width at 1774px).
const scenes = {
  cozinha: 'cozinha-natural-v5-modulos',
  sala: 'sala_jantar',
  'wc-servico': 'wc_social',
  suite: 'suite',
  'wc-suite': 'banho_suite',
  sotao: 'sotao_bilhar-v2',
};
const details = {
  'cozinha/cabinet-front': ['Madeira e branco', 913, 437, 387],
  'cozinha/worktop': ['Pedra escura', 903, 495, 103],
  'cozinha/wall-tile': ['Preto com veios claros', 954, 461, 104],
  'cozinha/sink': ['Cuba retangular', 958, 501, 107],
  'cozinha/kitchen-tap': ['Torneira curva', 1014, 485, 96, 'ia/cozinha/kitchen-tap--orig'],
  'sala/skirting': ['Rodapé branco', 1491, 780, 172],
  'sala/window': ['Perfil escuro', 968, 441, 128],
  'suite/wardrobe': ['Madeira com portas de abrir', 700, 438, 567],
  'suite/interior-door': ['Madeira natural', 518, 463, 318],
  'suite/door-handle': ['Puxador preto', 532, 507, 61],
  'wc-servico/wall-tile': ['Marmoreado claro', 379, 416, 330],
  'wc-servico/bath-furniture': ['Madeira com duas portas', 1048, 692, 257],
  'wc-servico/basin': ['Cuba oval de pousar', 1054, 606, 185],
  'wc-servico/basin-tap': ['Torneira de parede preta', 1090, 545, 129],
  'wc-servico/toilet': ['Sanita suspensa branca', 842, 666, 190],
  'wc-servico/toilet-seat': ['Tampo a condizer', 845, 655, 150],
  'wc-servico/interior-door': ['Porta branca lisa', 1287, 551, 321],
  'wc-servico/door-handle': ['Puxador preto', 1206, 630, 83],
  'wc-suite/floor-wet': ['Cerâmica clara', 886, 772, 243],
  'wc-suite/wall-tile': ['Marmoreado claro', 1514, 387, 349],
  'wc-suite/bath-furniture': ['Madeira com três gavetas', 1030, 656, 278],
  'wc-suite/basin': ['Lavatório integrado', 1033, 578, 258],
  'wc-suite/basin-tap': ['Torneira preta', 1053, 532, 102],
  'wc-suite/toilet': ['Sanita suspensa branca', 882, 606, 108],
  'wc-suite/toilet-seat': ['Tampo a condizer', 884, 594, 98],
  'wc-suite/shower-tray': ['Duche ao nível do chão', 781, 595, 176],
  'wc-suite/shower-screen': ['Vidro com quadrícula preta', 796, 472, 426],
  'wc-suite/shower-tap': ['Duche embutido preto', 784, 452, 270],
  'wc-suite/interior-door': ['Madeira natural', 1223, 484, 136],
  'wc-suite/door-handle': ['Porta aberta na visita', 1236, 576, 150],
  // The landing keeps the timber steps in the photo until a finish is applied.
  'sotao/floor-dry': ['Madeira e degraus originais', 892, 685, 368, 'sotao_chegada'],
  'sotao/skirting': ['Rodapé da visita', 1506, 615, 201],
  'sotao/window': ['Perfil em madeira', 718, 346, 154],
  'sotao/interior-door': ['Madeira natural', 667, 448, 182],
  'sotao/door-handle': ['Puxador preto', 686, 466, 36],
};

export function originalOption(room, part) {
  const key = room + '/' + part;
  if (catalogue[key]) return {id:catalogue[key]};
  const detail = details[key];
  if (!detail) return null;
  const [title, x, y, width, scene = scenes[room]] = detail;
  return {
    id:'original-' + room + '-' + part, part, title,
    sample:{src:'/pano/' + scene + '.webp', x, y, width},
  };
}
