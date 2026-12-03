import path from 'node:path';
import ts from 'typescript';
import type { Diagnostic } from '../model';

export function configuredOptions(root: string, diagnostics: Diagnostic[]): ts.CompilerOptions {
  const options: ts.CompilerOptions = {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
  };
  const configPath = ts.findConfigFile(root, (file) => ts.sys.fileExists(file));
  if (!configPath) return options;
  const config = ts.readConfigFile(configPath, (file) => ts.sys.readFile(file));
  if (config.error) {
    diagnostics.push({
      ruleId: 'DEPS-002',
      path: path.relative(root, configPath).split(path.sep).join('/'),
      message: ts.flattenDiagnosticMessageText(config.error.messageText, '\n'),
    });
    return options;
  }
  return {
    ...options,
    ...ts.parseJsonConfigFileContent(config.config, ts.sys, path.dirname(configPath)).options,
  };
}
