import re

with open('src/App.tsx', 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Remove obsolete demo page imports
content = re.sub(r"import AuthGateDemoPage.*\n", "", content)
content = re.sub(r"import SandboxPage.*\n", "", content)
content = re.sub(r"import StudentDemoPage.*\n", "", content)
content = re.sub(r"import TeacherDemoPage.*\n", "", content)
content = re.sub(r"import ParentDemoPage.*\n", "", content)
content = re.sub(r"import DemoFocusLayout.*\n", "", content)

# 2. Replace the /demo route entirely
demo_routes_block = """          <Route
            path="/demo/*"
            element={
              <DemoTelemetryProvider>
                <DemoProvider>
                  <DemoAuthProvider>
                    <Routes>
                      <Route path="teacher" element={<TeacherShellLayout />}>
                        <Route index element={<TeacherDashboardPage embeddedInShell isDemoMode={true} />} />
                        <Route path="copilot" element={<TeacherCopilotPage embeddedInShell isDemoMode={true} />} />
                      </Route>
                      <Route path="student" element={<StudentShellLayout />}>
                        <Route index element={<StudentDashboardPage embeddedInShell isDemoMode={true} />} />
                        <Route path="copilot" element={<StudentCopilotPage embeddedInShell isDemoMode={true} />} />
                      </Route>
                      <Route path="parent" element={<ParentShellLayout />}>
                        <Route index element={<ParentDashboardPage embeddedInShell isDemoMode={true} />} />
                        <Route path="copilot" element={<ParentCopilotPage embeddedInShell isDemoMode={true} />} />
                      </Route>
                    </Routes>
                  </DemoAuthProvider>
                </DemoProvider>
              </DemoTelemetryProvider>
            }
          />"""

content = re.sub(
    r'<Route path="/demo" element={<SandboxPage />} />\s*<Route\s*path="/demo/\*".*?</DemoTelemetryProvider>\s*}\s*/>',
    demo_routes_block,
    content,
    flags=re.DOTALL
)

with open('src/App.tsx', 'w', encoding='utf-8') as f:
    f.write(content)

print("Updated App.tsx")
