// Opt-in visual previews. All animation geometry and content are shared.
const palettes = {
  porcelain: {
    bench: { white: '#f0f5fa', metal: '#a2b5cc', dark: '#304d6a', blue: '#78a9dc', yellow: '#b9c7d5', clear: '#d2e4f4' },
    rotor: { highlight: '#d3e4f4', metalTint: '#8ba6c1', capTint: '#235faa', shadow: '#102c48' },
    room: { wall: '#dce7f1', trim: '#afc6da', white: '#f5faff', floor: '#d6e0eb', wood: '#97a9bc', sage: '#6f9dcc', green: '#245da6', dark: '#28425e', metal: '#9ab3ca', glass: '#c2ddef', blue: '#7ea6d1', paperBack: '#dbe7f1', paperEdge: '#a4b9cb', shadow: '#234262', screen: '#dae9f8' },
    lighting: { sky: '#f7fcff', ground: '#afc3d7', sun: '#f9fcff', fill: '#dbeaff' },
    document: { paper: '#f5faff', ink: '#142e4a', muted: '#526d89', accent: '#245da6', rule: '#cbdceb' },
    calendar: ['#dce7f4', '#afcbe9', '#7ba8da', '#467caf', '#245da6'],
  },
  midnight: {
    bench: { white: '#c3d5df', metal: '#69869b', dark: '#27495e', blue: '#83b7d4', yellow: '#b8a6dc', clear: '#88bacf' },
    rotor: { highlight: '#6a9ebd', metalTint: '#364d6c', capTint: '#1b8194', shadow: '#030b19' },
    room: { wall: '#26364a', trim: '#394b65', white: '#52667a', floor: '#263345', wood: '#45566c', sage: '#2f7288', green: '#52c6dd', dark: '#142334', metal: '#8c9eb6', glass: '#466375', blue: '#597b9b', paperBack: '#b5c7d8', paperEdge: '#8099af', shadow: '#152437', screen: '#122335' },
    lighting: { sky: '#e1f1ff', ground: '#65718c', sun: '#c4ddff', fill: '#b3aeef' },
    document: { paper: '#e8f1f8', ink: '#132b40', muted: '#455c73', accent: '#17657e', rule: '#b9cad9' },
    calendar: ['#344961', '#335f75', '#297d96', '#3faec5', '#83e6ec'],
  },
  archive: {
    bench: { white: '#f4e9d5', metal: '#b6a28d', dark: '#594036', blue: '#9caabd', yellow: '#c49b68', clear: '#e8d8c2' },
    rotor: { highlight: '#e0c6a7', metalTint: '#b19a80', capTint: '#964b32', shadow: '#3a2319' },
    room: { wall: '#e4d7c3', trim: '#bca68c', white: '#f5ebd9', floor: '#d5c5ae', wood: '#a47551', sage: '#bf8e71', green: '#8c4932', dark: '#493329', metal: '#b6a28d', glass: '#dfd2b9', blue: '#9aa9ab', paperBack: '#e2d1b9', paperEdge: '#ad977a', shadow: '#624638', screen: '#f0e0ca' },
    lighting: { sky: '#fff4df', ground: '#c6a98e', sun: '#ffecd4', fill: '#ead6bc' },
    document: { paper: '#fff4e2', ink: '#3c2a22', muted: '#745d4e', accent: '#98482e', rule: '#d7bfa2', titleFont: 'Georgia, "Times New Roman", "DejaVu Serif", serif' },
    calendar: ['#eadbc7', '#ddbb98', '#c78b62', '#af6847', '#88432e'],
  },
};

export function siteTheme(name = typeof document === 'undefined' ? '' : document.documentElement.dataset.style) {
  return Object.hasOwn(palettes, name) ? palettes[name] : {};
}
