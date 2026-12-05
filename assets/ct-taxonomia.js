// This code is included in separate Apps Script and site builds from one taxonomy.
function ctTaxonomiaMotor(def) {
  var categories=Object.freeze(def.categorias.slice()), genres=Object.freeze(def.generos.slice());
  var shortcuts=Object.freeze(def.atalhos.map(function(a){return Object.freeze(a.slice());}));
  function key(value){return typeof value==='string'?value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim():'';}
  function validate(input){
    if(!input||typeof input!=='object'||Array.isArray(input)||!categories.includes(input.categoria)||!Array.isArray(input.generos)||
       !input.generos.length||input.generos.length>genres.length||input.generos.some(function(g){return !genres.includes(g);}))return null;
    var unique=new Set(input.generos);
    return {categoria:input.categoria,generos:genres.filter(function(g){return unique.has(g);})};
  }
  function list(visual){return visual&&Array.isArray(visual.generos)?genres.filter(function(g){return visual.generos.includes(g);}):[];}
  function shortcut(id,event){
    var visual=event.visual||{},c=key(visual.categoria),g=list(visual).map(key);
    switch(id){
      case 'stand-up': return g.includes('stand up comedy')||c==='stand up comedy';
      case 'musica': return g.some(function(t){return ['show de musica','musica instrumental','musical'].includes(t);})||
        ['musica','samba pagode','samba e pagode'].includes(c);
      case 'festas':return c==='festas e shows';
      case 'espetaculos':return c==='espetaculos';
      case 'danca':return g.includes('danca')||c==='danca';
      case 'carnaval':return c==='carnaval';
      case 'cinemas':return c==='cinema'||c==='cinemas';
      case 'teatro':return c==='teatro'||(c==='espetaculos'&&/(^| )teatro( |$)/.test(key([event.nome,visual.descricaoCurta].join(' '))));
      default:return false;
    }
  }
  return Object.freeze({categories:categories,genres:genres,shortcuts:shortcuts,key:key,validate:validate,list:list,shortcut:shortcut});
}

var CTTaxonomia=ctTaxonomiaMotor({"categorias":["Carnaval","Cinema","Competição ou torneio","Corporativo","Corrida","Curso, aula, treinamento ou workshop","Drive-in","Espetáculos","Feira, festival ou exposição","Festas e shows","Meetup ou evento de networking","Missa ou culto","Outro","Palestra, congresso ou seminário","Parque temático","Passeios, excursões ou tour","Retiro ou acampamento"],"generos":["Ação","Biográfico","Comédia","Comédia dramática","Contação","Cult","Dança","Drama","Educação","Espírita","Experimental","Experiência","Ilusionismo","Infantil","Instalação","Literatura","Musical","Mágica","Música Instrumental","Oficina","Performance","Show de Música","Stand up comedy"],"atalhos":[["Stand Up Comedy","stand-up"],["Música","musica"],["Festas e shows","festas"],["Espetáculos","espetaculos"],["Dança","danca"],["Carnaval","carnaval"],["Cinemas","cinemas"],["Teatro","teatro"]]});
if(typeof module==='object'&&module.exports)module.exports=CTTaxonomia;
