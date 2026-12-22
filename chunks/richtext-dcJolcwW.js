/*! v0.1.0 | h6a4ffc17 */
function e(e){let t=document.createElement(`div`);return t.innerHTML=e,t.textContent?.trim()??``}function t(t){if(!t)return[];let n=[...t.querySelectorAll(`p`)],r=(n.length?n.map(e=>e.innerHTML):[t.innerHTML]).flatMap(e=>e.split(/<br\s*\/?>/i)).map(e).filter(Boolean),i=t.textContent?.trim();return r.length?r:i?[i]:[]}function n(e){return t(e).join(`
`)}export{n,t};