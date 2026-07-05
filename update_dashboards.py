import re

def process_file(filepath):
    try:
        with open(filepath, 'r', encoding='utf-8') as f:
            content = f.read()
    except:
        return

    # Replace fallbackName
    content = re.sub(
        r"const fallbackName = currentUser\?\.preferredName \?\? currentUser\?\.name \?\? '([^']+)'\s*;",
        r"const fallbackName = isDemo ? 'Guest' : (currentUser?.preferredName ?? currentUser?.name ?? '\1');",
        content
    )

    # Remove the React.useEffect that calls login('teacher_1', ...) or similar
    content = re.sub(
        r"// Ensure demo user is \"logged in\".*?}, \[isDemo, currentUser, login\]\);\s*",
        "",
        content,
        flags=re.DOTALL
    )

    # Overwrite the file
    with open(filepath, 'w', encoding='utf-8') as f:
        f.write(content)

    print(f"Processed {filepath}")

process_file('src/pages/TeacherDashboardPage.tsx')
process_file('src/pages/StudentDashboardPage.tsx')
process_file('src/pages/ParentDashboardPage.tsx')
