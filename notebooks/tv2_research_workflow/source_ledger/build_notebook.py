"""Export reviewed notebook14 rather than regenerate obsolete embedded notebook content."""
import argparse,subprocess,sys
from pathlib import Path
def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output-dir',required=True)
    args=parser.parse_args()
    subprocess.run([sys.executable,str(Path(__file__).resolve().parents[1]/'build_notebooks.py'),'--only','14_','--output-dir',args.output_dir],check=True)
if __name__=='__main__':main()
