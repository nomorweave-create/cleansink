const {chromium}=require('playwright');(async()=>{const D=__dirname+'/';const b=await chromium.launch();
const p=await b.newPage({viewport:{width:3024,height:7560}});await p.goto('file://'+D+'index.html');await p.evaluate(()=>document.fonts.ready);
console.log(await p.evaluate(()=>[...document.querySelectorAll('.a,.a *,.pr,.pr *,.tx,.tx *')].filter(e=>e.scrollWidth>e.clientWidth+2&&e.clientWidth).map(e=>e.className+e.tagName+e.textContent.slice(0,20))));
await p.screenshot({path:'/tmp/stand.png'});if(process.argv[2])await p.pdf({path:process.argv[2],width:'800mm',height:'2000mm',printBackground:true,preferCSSPageSize:true});await b.close()})()
