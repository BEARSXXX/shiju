from pathlib import Path
from backend.cases import load_cases

if __name__ == '__main__':
    cases = load_cases(Path(__file__).parent / 'cases')
    for case in cases.values():
        print(f"PASS {case['id']} v{case['version']}: {len(case['nodes'])} nodes")
