function magnet(input){
  if(typeof input!=='string'||input.length>8192||!/^magnet:\?/i.test(input))throw Error('Introduz um link magnet.')
  const params=new URL(input).searchParams
  const hash=params.getAll('xt').find(x=>/^urn:btih:([a-f0-9]{40}|[a-z2-7]{32})$/i.test(x))
  if(!hash)throw Error('Magnet BitTorrent v1 inválido.')
  const suffix=new URLSearchParams()
  if(params.get('dn'))suffix.set('dn',params.get('dn'))
  for(const tr of params.getAll('tr'))if(/^(https?|udp):\/\//i.test(tr))suffix.append('tr',tr)
  return 'magnet:?xt=urn:btih:'+hash.slice(9)+(suffix.size?'&'+suffix:'')
}
module.exports=magnet
