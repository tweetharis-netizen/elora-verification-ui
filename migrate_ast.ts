import { Project, SyntaxKind, CallExpression } from 'ts-morph';

const project = new Project({
  tsConfigFilePath: './tsconfig.json', // or standard tsconfig.json depending on project
  skipAddingFilesFromTsConfig: true
});

project.addSourceFilesAtPaths("server/**/*.ts");

function makeContainingFunctionsAsync(node: any) {
    let current = node.getParent();
    while (current) {
        if (
            current.getKind() === SyntaxKind.FunctionDeclaration ||
            current.getKind() === SyntaxKind.MethodDeclaration ||
            current.getKind() === SyntaxKind.ArrowFunction ||
            current.getKind() === SyntaxKind.FunctionExpression
        ) {
            if (!current.isAsync()) {
                current.setIsAsync(true);
                
                // Wrap return type in Promise if it exists and isn't already a Promise
                const returnTypeNode = current.getReturnTypeNode();
                if (returnTypeNode && !returnTypeNode.getText().startsWith('Promise<') && returnTypeNode.getText() !== 'any') {
                    current.setReturnType(`Promise<${returnTypeNode.getText()}>`);
                }
            }
            break;
        }
        current = current.getParent();
    }
}

let modifiedCount = 0;

for (const sourceFile of project.getSourceFiles()) {
    let hasChangesInFile = false;

    while (true) {
        let madeChange = false;
        const callExpressions = sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression);

        for (const callExpr of callExpressions) {
            const expression = callExpr.getExpression();
            if (expression.getKind() === SyntaxKind.PropertyAccessExpression) {
                const propAccess = expression.asKind(SyntaxKind.PropertyAccessExpression);
                if (!propAccess) continue;

                const name = propAccess.getName();
                if (['get', 'all', 'run'].includes(name)) {
                    // Check for db.get(...) or db.all(...) or db.run(...)
                    if (propAccess.getExpression().getText() === 'db') {
                        const parent = callExpr.getParent();
                        if (parent && parent.getKind() !== SyntaxKind.AwaitExpression) {
                            makeContainingFunctionsAsync(callExpr);
                            callExpr.replaceWithText(`await ${callExpr.getText()}`);
                            madeChange = true;
                            hasChangesInFile = true;
                            break;
                        }
                    }

                    const innerExpr = propAccess.getExpression();
                    if (innerExpr.getKind() === SyntaxKind.CallExpression) {
                        const innerCall = innerExpr.asKind(SyntaxKind.CallExpression);
                        if (innerCall) {
                            const innerPropAccess = innerCall.getExpression().asKind(SyntaxKind.PropertyAccessExpression);
                            if (innerPropAccess && innerPropAccess.getName() === 'prepare') {
                                const innerMostExpr = innerPropAccess.getExpression();
                                if (innerMostExpr.getText() === 'sqliteDb' || innerMostExpr.getText() === 'db') {
                                    const parent = callExpr.getParent();
                                    if (parent && parent.getKind() !== SyntaxKind.AwaitExpression) {
                                        makeContainingFunctionsAsync(callExpr);
                                        callExpr.replaceWithText(`await ${callExpr.getText()}`);
                                        madeChange = true;
                                        hasChangesInFile = true;
                                        break; // Break to re-fetch descendants
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        if (!madeChange) {
            break; // No more changes to make in this file
        }
    }

    if (hasChangesInFile) {
        sourceFile.saveSync();
        modifiedCount++;
        console.log(`Modified ${sourceFile.getFilePath()}`);
    }
}

console.log(`Successfully added await to sqliteDb calls in ${modifiedCount} files.`);
