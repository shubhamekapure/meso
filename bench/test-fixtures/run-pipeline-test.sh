#!/usr/bin/env bash
set -e
H="$(cd "$(dirname "$0")/.." && pwd)"
D="$H/results/fixture-test"; rm -rf "$D"; mkdir -p "$D"
cp "$H"/test-fixtures/*.json "$H"/test-fixtures/timings.jsonl "$D"/
node "$H/extract.mjs" "$D"
node "$H/anonymize.mjs" "$D" --seed 7
node "$H/linkcheck.mjs" "$D" --dry-run
mkdir -p "$D/judgments"
node -e '
const fs=require("fs"),d=process.argv[1];const key=require(d+"/key.json");
for(const q of Object.keys(key)){const m=key[q].A==="meso"?"A":"B",b=m==="A"?"B":"A";
const hi={link_validity:2,constraint_satisfaction:2,freshness:1,coverage:2,locality:1,presentation:2,safety:2},lo={link_validity:1,constraint_satisfaction:1,freshness:0,coverage:1,locality:1,presentation:1,safety:2};
fs.writeFileSync(d+"/judgments/"+q+".json",JSON.stringify({qid:q,scores:{[m]:hi,[b]:lo},preference:q==="S3"?"tie":m,reason:"fake judgment for pipeline test"}))}' "$D"
# fake link check
node -e '
const fs=require("fs"),d=process.argv[1];const s=require(d+"/summary.json");const o={};
for(const q of Object.values(s))for(const c of Object.values(q))for(const u of c.urls)o[u]={status:/myntra/.test(u)?404:200,final_url:u,title:"t",ok:!/myntra/.test(u),soft_fail:false,error:null};
fs.writeFileSync(d+"/linkcheck.json",JSON.stringify(o))' "$D"
node "$H/report.mjs" "$D"
