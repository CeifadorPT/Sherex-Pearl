const fs=require('node:fs')
const file=require.resolve('webtorrent').replace(/index\.js$/,'lib/torrent.js')
// WebTorrent 2.8.5 passes a hex string to uint8-util's byte-array helper in two debug labels.
const src=fs.readFileSync(file,'utf8')
const fixed=src.replaceAll('arr2hex(parsedTorrent.infoHash).substring(0, 7)','parsedTorrent.infoHash.substring(0, 7)')
if(fixed!==src)fs.writeFileSync(file,fixed)
