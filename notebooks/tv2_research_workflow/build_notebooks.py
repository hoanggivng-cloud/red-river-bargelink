"""Export clean copies of canonical reviewed notebooks; never overwrite the originals."""
import argparse
from pathlib import Path
import nbformat

HERE=Path(__file__).resolve().parent
TASKS=[{'file': '01_Source_Collection'}, {'file': '02_Logistics_Locations'}, {'file': '03_Road_Routing'}, {'file': '04_Road_Access'}, {'file': '05_Road_Price_Eligibility'}, {'file': '06_Handling_Cost'}, {'file': '07_Barge_Transportation_Cost'}, {'file': '08_Schedule_Transit_Time'}, {'file': '09_Barge_Capacity'}, {'file': '10_Cost_Model_Sensitivity'}, {'file': '11_Provenance_Validation'}, {'file': '12_F5_Data_Contract'}, {'file': '13_Approved_Research_Dataset'}, {'file': '14_Source_and_Coordinate_Ledger'}]

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output-dir',type=Path,required=True)
    parser.add_argument('--only')
    args=parser.parse_args()
    output=args.output_dir.resolve()
    if output==HERE or HERE in output.parents:
        parser.error('Export into a new directory outside the canonical workflow folder.')
    chosen=[t for t in TASKS if not args.only or t['file'].startswith(args.only)]
    if not chosen: parser.error('No notebook matches --only.')
    if output.exists() and any(output.iterdir()): parser.error('Output directory must be empty/new.')
    output.mkdir(parents=True,exist_ok=True)
    for task in chosen:
        nb=nbformat.read(HERE/(task['file']+'.ipynb'),as_version=4)
        for cell in nb.cells:
            if cell.cell_type=='code': cell.outputs=[];cell.execution_count=None
        nbformat.validate(nb)
        (output/(task['file']+'.ipynb')).write_text(nbformat.writes(nb),encoding='utf-8',newline='\n')
    print('Exported clean canonical copies:',len(chosen))

if __name__=='__main__': main()
