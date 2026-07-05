const fs = require('fs');

let content = fs.readFileSync('src/App.tsx', 'utf-8');

// 1. Remove obsolete demo page imports
content = content.replace(/import AuthGateDemoPage.*\n/g, "");
content = content.replace(/import SandboxPage.*\n/g, "");
content = content.replace(/import StudentDemoPage.*\n/g, "");
content = content.replace(/import TeacherDemoPage.*\n/g, "");
content = content.replace(/import ParentDemoPage.*\n/g, "");
content = content.replace(/import DemoFocusLayout.*\n/g, "");

// 2. Replace the /demo route entirely
const demoRoutesBlock = `          <Route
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
          />`;

content = content.replace(
    /<Route path="\/demo" element={<SandboxPage \/>} \/>\s*<Route\s*path="\/demo\/\*".*?<\/DemoTelemetryProvider>\s*}\s*\/>/s,
    demoRoutesBlock
);

fs.writeFileSync('src/App.tsx', content, 'utf-8');
console.log("Updated App.tsx");
