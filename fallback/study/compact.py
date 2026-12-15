"""Small, language-independent data for the two offline pages. No dependencies."""
from pathlib import Path
import csv,json
HERE=Path(__file__).resolve().parent


def compact():
    v={'frozen':json.loads((HERE/'frozen.json').read_bytes())['policy']}
    records={}
    with (HERE/'runs.csv').open(newline='')as h:
        for r in csv.DictReader(h):
            records.setdefault((r['batch'],r['case_id']),{})[r['model']]=[
                *[int(r[x])for x in ['input_tokens','output_tokens','fence','valid','correct']],
                json.loads(r['valid_answer'])if r['valid_answer']else None]
    for batch in ['first','fresh']:
        v[batch]=[[n,z['a'],z['m'],z['b']]for(k,n),z in records.items() if k==batch]
        assert len(v[batch])==288
    return v


if __name__=='__main__':
    print(json.dumps(compact(),separators=(',',':')))
