import os

def find_bug():
    src_dir = os.path.join(os.getcwd(), 'src')
    for root, dirs, files in os.walk(src_dir):
        for file in files:
            if file.endswith('.tsx') or file.endswith('.ts'):
                path = os.path.join(root, file)
                try:
                    with open(path, 'r', encoding='utf-8') as f:
                        lines = f.readlines()
                        for i, line in enumerate(lines):
                            if 'student' in line.lower() and 'parent' in line.lower():
                                print(f"{path}:{i+1}: {line.strip()}")
                            elif 'onclick' in line.lower() and ('student' in line.lower() or 'parent' in line.lower()):
                                # print nearby lines too
                                # Just searching for the exact bug string
                                pass
                except Exception as e:
                    pass

find_bug()
