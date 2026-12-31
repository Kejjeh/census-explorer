'use strict';
const {series}=require('../intelligence/support');
const d={history:require('../intelligence/history.json'),funding:require('../intelligence/funding.json')};
const rows=Object.keys(d.history.history).flatMap(key=>series(d,key).map(
  ({cert,year,operating,income,aid,adjusted,gap})=>({cert,year,operating,income,aid,adjusted,gap})));
process.stdout.write(JSON.stringify(rows));
