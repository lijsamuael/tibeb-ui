import { spawn } from "child_process"
import path from "path"
import chalk from "chalk"
import ora from "ora"
import { detectPackageManager, getInstallCommand } from "./detectPkgManager.js"
import fs from "fs-extra"

/**
 * Installs npm dependencies
 * @param {string[]} packages - Array of package names to install
 * @returns {Promise<boolean>}
 */
export async function installDependencies(packages) {
  if (!packages || packages.length === 0) {
    console.log(chalk.yellow("No packages to install"))
    return true
  }

  console.log(chalk.blue(`Packages to install: ${packages.join(', ')}`))
  
  try {
    const pkgManager = await detectPackageManager()
    console.log(chalk.blue(`Detected package manager: ${pkgManager}`))
    
    const command = getInstallCommand(pkgManager, packages)
    console.log(chalk.blue(`Install command: ${command}`))

    // Check if we have write access to node_modules
    const nodeModulesPath = path.join(process.cwd(), 'node_modules')
    try {
      await fs.access(nodeModulesPath, fs.constants.W_OK)
    } catch (err) {
      console.log(chalk.yellow(`Warning: No write access to ${nodeModulesPath}. You may need to use sudo.`))
    }

    const spinner = ora(`Installing ${packages.length} dependencies with ${pkgManager}...`).start()

    return new Promise((resolve) => {
      const [cmd, ...args] = command.split(" ")
      const child = spawn(cmd, args, {
        stdio: "inherit", // Show install output
        shell: true,
      })

      let stdoutData = ''
      let stderrData = ''

      if (child.stdout) {
        child.stdout.on('data', (data) => {
          stdoutData += data.toString()
        })
      }

      if (child.stderr) {
        child.stderr.on('data', (data) => {
          stderrData += data.toString()
        })
      }

      child.on("close", (code) => {
        if (code === 0) {
          spinner.succeed(chalk.green(`Successfully installed ${packages.length} dependencies`))
          resolve(true)
        } else {
          spinner.fail(chalk.red(`Failed to install dependencies (code ${code})`))
          if (stderrData) {
            console.error(chalk.red('Error output:'))
            console.error(stderrData)
          }
          resolve(false)
        }
      })

      child.on("error", (error) => {
        spinner.fail(chalk.red(`Failed to execute install command: ${error.message}`))
        console.error(error)
        resolve(false)
      })
    })
  } catch (error) {
    console.error(chalk.red(`Error during dependency installation: ${error.message}`))
    console.error(error)
    return false
  }
}

/**
 * Extracts import statements from component code to determine dependencies
 * @param {string} content - Component file content
 * @returns {string[]} - Array of package names
 */
export function extractDependencies(content) {
  const dependencies = new Set()
  const importRegex = /import\s+.*?\s+from\s+['"]([^'"]+)['"]/g

  let match
  while ((match = importRegex.exec(content)) !== null) {
    const importPath = match[1]

    // Skip relative imports and built-in modules
    if (!importPath.startsWith(".") && !importPath.startsWith("/") && !isBuiltinModule(importPath)) {
      // Extract package name (handle scoped packages)
      const packageName = importPath.startsWith("@")
        ? importPath.split("/").slice(0, 2).join("/")
        : importPath.split("/")[0]

      dependencies.add(packageName)
    }
  }

  return Array.from(dependencies)
}

/**
 * Checks if a module is a Node.js built-in module
 * @param {string} moduleName
 * @returns {boolean}
 */
function isBuiltinModule(moduleName) {
  const builtins = [
    "fs",
    "path",
    "os",
    "crypto",
    "http",
    "https",
    "url",
    "util",
    "events",
    "stream",
    "buffer",
    "child_process",
    "cluster",
  ]
  return builtins.includes(moduleName)
}
