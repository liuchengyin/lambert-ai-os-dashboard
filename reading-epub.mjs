import {unzipSync,strFromU8} from './vendor/fflate-0.8.2/index.mjs';
const MAX_EXPANDED=64*1024*1024;
function xml(text){
 if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('EPUB 含不支持的 XML 声明');
 const doc=new DOMParser().parseFromString(text,'application/xml');
 if(doc.getElementsByTagName('parsererror').length)throw Error('EPUB 目录格式损坏');
 return doc;
}
const nodes=(doc,name)=>[...doc.getElementsByTagNameNS('*',name)];
function pathFrom(base,href){
 const url=new URL(href,new URL(base,'https://epub.invalid/'));
 if(url.origin!=='https://epub.invalid')throw Error('EPUB 不支持外部章节');
 return decodeURIComponent(url.pathname.slice(1));
}
export async function readEpub(file){
 let total=0;
 const files=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter(entry){
  total+=entry.originalSize;
  if(total>MAX_EXPANDED||entry.originalSize>16*1024*1024)throw Error('EPUB 解压内容过大');
  return true;
 }});
 const text=name=>{if(!files[name])throw Error(`EPUB 缺少内容：${name}`);return strFromU8(files[name]);};
 if(text('mimetype').trim()!=='application/epub+zip')throw Error('文件不是有效 EPUB');
 if(files['META-INF/encryption.xml'])throw Error('暂不支持加密 EPUB，请使用无加密版本');
 const root=nodes(xml(text('META-INF/container.xml')),'rootfile')[0]?.getAttribute('full-path');
 if(!root)throw Error('EPUB 缺少书籍目录');
 const opf=xml(text(root));const manifest=new Map(nodes(opf,'item').map(el=>[el.getAttribute('id'),el]));
 const chapters=nodes(opf,'itemref').filter(el=>el.getAttribute('linear')!=='no').map(el=>{
  const item=manifest.get(el.getAttribute('idref'));
  if(!item||!['application/xhtml+xml','text/html'].includes(item.getAttribute('media-type')))throw Error('EPUB 章节格式不支持');
  const source=pathFrom(root,item.getAttribute('href'));
  return {source,html:text(source)};
 });
 if(!chapters.length)throw Error('EPUB 没有可阅读章节');
 return {numPages:chapters.length,chapters};
}
// Copy text and a small set of structural tags into our document. Book scripts,
// attributes, CSS, frames and remote resources never enter the live DOM.
export function chapterContent(html){
 const template=document.createElement('template');template.innerHTML=html;
 const allowed=new Set(['P','DIV','SECTION','H1','H2','H3','H4','H5','H6','BLOCKQUOTE','UL','OL','LI','BR','EM','STRONG','B','I','SPAN','PRE','CODE','HR','SUP','SUB']);
 const blocked=new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','LINK','META','SVG','MATH','FORM','IMG','AUDIO','VIDEO']);
 function copy(node){
  if(node.nodeType===3)return document.createTextNode(node.textContent);
  const out=document.createDocumentFragment();
  if(node.nodeType===11){for(const child of node.childNodes)out.append(copy(child));return out;}
  if(node.nodeType!==1||blocked.has(node.tagName))return out;
  const target=allowed.has(node.tagName)?document.createElement(node.tagName.toLowerCase()):out;
  for(const child of node.childNodes)target.append(copy(child));
  return target;
 }
 return copy(template.content);
}
export function createEpubViewer({shell,onPage}){
 let book=null,page=1;
 function goTo(value){
  if(!book)return;
  page=Math.min(book.numPages,Math.max(1,Math.floor(Number(value))||1));
  const article=document.createElement('article');article.className='book-epub-chapter';
  article.append(chapterContent(book.chapters[page-1].html));shell.replaceChildren(article);shell.scrollTop=0;onPage(page);
 }
 return {open(value,resume){book=value;shell.dataset.mode='epub';shell.setAttribute('aria-label','EPUB 章节阅读区域');goTo(resume);},goTo,close(){book=null;shell.replaceChildren();}};
}
