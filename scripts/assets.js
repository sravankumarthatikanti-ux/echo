import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';

const icons='arrow-right arrow-left arrow-up-right circle-play fingerprint lock-keyhole network shield-check scan-eye radar clock-3 key-round scan-line circle-check layout-dashboard scan-search folders badge-check bell panel-left-close menu search circle-user-round x image maximize-2 pencil trash-2 download check-check image-plus log-in log-out rotate-ccw wifi-off copy'.split(' ');
const symbols=icons.map(name=>{
  const svg=readFileSync('node_modules/lucide-static/icons/'+name+'.svg','utf8');
  const contents=svg.slice(svg.indexOf('>',svg.indexOf('<svg'))+1,svg.lastIndexOf('</svg>'));
  return '<symbol id="'+name+'" viewBox="0 0 24 24">'+contents+'</symbol>';
});
writeFileSync('public/assets/icons.svg','<svg xmlns="http://www.w3.org/2000/svg">'+symbols.join('\n')+'</svg>');
copyFileSync('node_modules/lucide-static/LICENSE','public/assets/Lucide-LICENSE.txt');
for(const family of ['space-grotesk','inter','jetbrains-mono']){
  const base='node_modules/@fontsource-variable/'+family+'/';
  copyFileSync(base+'files/'+family+'-latin-wght-normal.woff2','public/assets/'+family+'.woff2');
  copyFileSync(base+'LICENSE','public/assets/'+family+'-LICENSE.txt');
}
