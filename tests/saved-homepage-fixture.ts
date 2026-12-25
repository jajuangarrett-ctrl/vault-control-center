import type { SavedHomepage } from '../src/saved-homepage';
export function fixture():SavedHomepage { return {
  format:'vcc-folder-homepage/1',id:'01234567-89ab-cdef-0123-456789abcdef',folder:'Programs/Example',page:'Programs/Example/Example Home.html',vault:'Fixture Vault',
  title:'Example Work Study',intro:'Program workspace · Saved local homepage',callout:'Jump into the resources you use most often.',defaultView:'live',
  documents:[{path:'Programs/Example/Program Overview/Program information.md',label:'Program information',description:'Start here'}],
  folders:[{path:'Programs/Example/Program Overview',label:'Program Overview',description:'Eligibility and program information'},{path:'Programs/Example/Forms & Documents',label:'Forms & Documents',description:'Forms and intake'},{path:'Programs/Example/Training',label:'Training',description:'Process guidance'},{path:'Programs/Example/Employer Outreach',label:'Employer Outreach',description:'Placements and partnerships'},{path:'Programs/Example/Meeting Notes',label:'Meeting Notes',description:'Committee and meeting references'},{path:'Programs/Example/Tasks',label:'Tasks',description:'Objectives and ongoing work'}],
  sections:['documents','folders','recent'],generated:'2026-12-24T20:00:00.000Z',revision:1,
  entries:[
    {path:'Programs/Example/Root note.md',kind:'file',mtime:1000,size:12},
    ...['Program Overview','Forms & Documents','Training','Employer Outreach','Meeting Notes','Tasks'].map(p=>({path:'Programs/Example/'+p,kind:'folder' as const,mtime:0,size:0})),
    {path:'Programs/Example/Program Overview/Program information.md',kind:'file',mtime:2000,size:16},
    {path:'Programs/Example/Forms & Documents/Form #1 & consent.pdf',kind:'file',mtime:3000,size:18},
    {path:'Programs/Example/Training/Very long file name with supporting documents and background information.md',kind:'file',mtime:4000,size:20},
  ]}; }
