'use strict';

async function verifiedJson(file,sha) {
  const res = await fetch('data/hospitals/compare/'+file);
  if (!res.ok) throw Error('Could not load comparison data.');
  const bytes = await res.arrayBuffer();
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
    n=>n.toString(16).padStart(2,'0')).join('');
  if (digest !== sha) throw Error('The comparison data changed. Reload the page for the published version.');
  return JSON.parse(new TextDecoder().decode(bytes));
}
