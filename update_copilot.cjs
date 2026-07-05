const fs = require('fs');

function processCopilotFile(filepath) {
    try {
        let content = fs.readFileSync(filepath, 'utf-8');
        
        // Replace contextMeta: !isDemo ? { ... } : undefined
        // We will just replace `!isDemo ? {` with `{ isDemoMode: isDemo,`
        // Wait, if it's undefined in demo mode, the rest of the fields might be null.
        // It's safer to just replace `contextMeta: !isDemo ? {` with `contextMeta: { isDemoMode: isDemo,`
        // and remove the `: undefined` at the end.
        
        content = content.replace(/contextMeta:\s*!isDemo\s*\?\s*\{/g, 'contextMeta: {\n                    isDemoMode: isDemo,');
        content = content.replace(/\}\s*:\s*undefined,/g, '},');

        fs.writeFileSync(filepath, content, 'utf-8');
        console.log("Processed " + filepath);
    } catch (e) {
        console.log("Failed " + filepath, e);
    }
}

processCopilotFile('src/pages/TeacherCopilotPage.tsx');
processCopilotFile('src/pages/StudentCopilotPage.tsx');
processCopilotFile('src/pages/ParentCopilotPage.tsx');
