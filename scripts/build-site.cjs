const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const output = path.join(root, '_site');
const assets = ['ticket-rules.js', 'app.js', 'standings.js', 'editions.js', 'weekly-tracker.js', 'live.js', 'props.js', 'analyzer.js', 'account-password.js', 'auth.js', 'styles.css', 'props.css', 'member.css', 'league-theme.css'];
assets.push('page-layout.js','page-layout.css','push.js','push-sw.js','manifest.webmanifest','hub-icon.svg','hub-icon.png');
fs.mkdirSync(output, { recursive: true });
fs.mkdirSync(path.join(output,'assets','helmets'),{recursive:true});
for(const file of fs.readdirSync(path.join(root,'assets','helmets')).filter(f=>f.endsWith('.webp'))) fs.copyFileSync(path.join(root,'assets','helmets',file),path.join(output,'assets','helmets',file));
const versions = new Map();
for (const asset of assets) {
  const bytes = fs.readFileSync(path.join(root, asset));
  versions.set(asset, crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 12));
  fs.writeFileSync(path.join(output, asset), bytes);
}
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/\b(src|href)="([^"]+)"/g,
  (match, attribute, asset) => versions.has(asset) ? `${attribute}="${asset}?v=${versions.get(asset)}"` : match);
for(const page of ['index.html','commissioner.html','my-bet.html']) fs.writeFileSync(path.join(output,page),html);
// Publish only the trip page's public assets; reference photos and booking data stay out.
const tripOutput = path.join(output, 'kentucky');
fs.mkdirSync(path.join(tripOutput, 'assets'), { recursive: true });
for (const file of ['trip.css', 'trip.js', 'gallery.js', 'favicon.svg']) {
  fs.copyFileSync(path.join(root, 'kentucky', file), path.join(tripOutput, file));
}
for (const name of ['hero', 'bourbon', 'racing', 'tailgate', 'dinner', 'touchdown']) {
  for (const suffix of ['', '-768']) {
    const file = `${name}${suffix}.webp`;
    fs.copyFileSync(path.join(root, 'kentucky', 'assets', file), path.join(tripOutput, 'assets', file));
  }
  // Remove obsolete generated copies; retain original artwork in the source tree.
  fs.rmSync(path.join(tripOutput, 'assets', `${name}.png`), { force: true });
}
for (const file of ['venmo-qr.jpg', 'paypal-qr.jpg', 'house-1.jpg', 'house-2.jpg', 'house-3.jpg', 'trip-photo-1.jpg', 'trip-photo-2.jpg', 'trip-thumb-1.jpg', 'trip-thumb-2.jpg']) {
  fs.copyFileSync(path.join(root, 'kentucky', 'assets', file), path.join(tripOutput, 'assets', file));
}
const tripVersion = asset => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'kentucky', asset))).digest('hex').slice(0, 12);
const tripHtml = fs.readFileSync(path.join(root, 'kentucky', 'index.html'), 'utf8')
  .replace(/\b(src|href)="((?:assets\/)?[\w.-]+\.(?:css|js|jpg|svg))"/g,
    (match, attribute, asset) => `${attribute}="${asset}?v=${tripVersion(asset)}"`)
  .replace(/assets\/[\w.-]+\.webp/g, asset => `${asset}?v=${tripVersion(asset)}`);
fs.writeFileSync(path.join(tripOutput, 'index.html'), tripHtml);
console.log('Prepared the public site with content-versioned asset URLs.');
const playoffs = path.join(output, 'the-league');
fs.mkdirSync(playoffs,{recursive:true});
for (const file of ['index.html','board.css','board.js','model.js','sw.js','manifest.webmanifest','tl192.png','tl512.png']) {
  fs.copyFileSync(path.join(root,'the-league',file),path.join(playoffs,file));
}
fs.copyFileSync(path.join(root,'supabase/functions/playoff-board/predictions.js'),path.join(playoffs,'predictions.js'));

// Separate installable app and push scope. Only public UI code is shared.
const duPlayoffs = path.join(output, 'du-shamers', 'playoffs');
fs.mkdirSync(duPlayoffs, {recursive:true});
for(const file of ['index.html','manifest.webmanifest','sw.js','du192.png','du512.png']){
  fs.copyFileSync(path.join(root,'du-shamers','playoffs',file),path.join(duPlayoffs,file));
}
for(const file of ['board.js','board.css','model.js','predictions.js']){
  fs.copyFileSync(path.join(playoffs,file),path.join(duPlayoffs,file));
}

const hunt = path.join(output,'hunt-ball');
fs.mkdirSync(hunt,{recursive:true});
for(const file of ['board.js','board.css','model.js','predictions.js']){
  fs.copyFileSync(path.join(playoffs,file),path.join(hunt,file));
}
for(const file of ['index.html','manifest.webmanifest','sw.js','hb192.png','hb512.png']){
  fs.copyFileSync(path.join(root,'hunt-ball',file),path.join(hunt,file));
}

const inbox = path.join(output, 'playoffs', 'commissioner');
fs.mkdirSync(inbox,{recursive:true});
for(const file of ['index.html','inbox.css','inbox.js']){
  fs.copyFileSync(path.join(root,'playoffs','commissioner',file),path.join(inbox,file));
}
