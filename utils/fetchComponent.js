import 'dotenv/config';
import fs from 'fs-extra';
import path from 'path';
import chalk from 'chalk';
import ora from 'ora';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import fetch from 'node-fetch';
import { execSync } from 'child_process';
import { installDependencies } from './installDeps.js';

/**
 * Capitalizes the first letter of a string
 * @param {string} str - The string to capitalize
 * @returns {string} - The string with first letter capitalized
 */
function capitalizeFirstLetter(str) {
  if (!str || typeof str !== 'string') return str
  return str.charAt(0).toUpperCase() + str.slice(1)
}

/**
 * Normalizes component name to match the expected format in the registry
 * @param {string} componentName - The component name to normalize
 * @returns {string} - The normalized component name
 */
function normalizeComponentName(componentName) {
  if (!componentName) return ''
  // Convert to PascalCase if it's kebab-case or snake_case
  return componentName
    .split(/[-_\s]+/)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join('')
}

/**
 * Fetches a component from the GitHub repository and installs its dependencies
 * @param {string} componentName - Name of the component to fetch
 * @param {Object} config - Configuration object from components.json
 * @param {Set} processedComponents - Set to track already processed components
 * @returns {Promise<{success: boolean, componentType?: string, localPath?: string, dependencies?: string[], componentDependencies?: string[]}>}
 */
export async function fetchComponent(componentName, config, processedComponents = new Set()) {
  // Normalize the component name to match registry format
  const normalizedComponentName = normalizeComponentName(componentName)
  const spinner = ora(`Processing component "${normalizedComponentName}"...`).start()
  
  try {
    // Check if component was already processed in this run
    if (processedComponents.has(componentName.toLowerCase())) {
      spinner.succeed(chalk.yellow(`✓ Component "${componentName}" already processed`))
      return { success: true, componentType: 'cached' }
    }
    processedComponents.add(componentName.toLowerCase())

    // Validate GitHub repository URL
    const repoInfo = parseGitHubUrl(config.registry)
    if (!repoInfo) {
      spinner.fail(chalk.red('✗ Invalid GitHub repository URL in config'))
      return { success: false }
    }

    // Load component registry
    const registry = await loadRegistry()
    if (!registry) {
      spinner.fail(chalk.red('✗ Failed to load component registry'))
      return { success: false }
    }

    // Check if component exists in registry
    const componentType = findComponentType(normalizedComponentName, registry) || 
                         findComponentType(componentName, registry)
    
    if (!componentType) {
      spinner.fail(chalk.red(`✗ Component "${componentName}" not found in registry`))
      return { success: false }
    }
    
    // Use the name as it appears in the registry
    const registryComponentName = findComponentNameInRegistry(componentName, registry) || 
                                findComponentNameInRegistry(normalizedComponentName, registry) || 
                                normalizedComponentName

    // Check if component already exists locally
    const existingComponent = await findExistingComponentLocally(componentName, config)
    if (existingComponent) {
      spinner.info(chalk.yellow(`✓ Component "${componentName}" already exists in ${existingComponent.type}`))
      return { 
        success: true, 
        componentType: existingComponent.type,
        localPath: existingComponent.path,
        alreadyExists: true
      }
    }

    // Get component dependencies from registry
    const componentDeps = getComponentDependencies(registryComponentName, componentType, registry) || {}
    const componentDepsList = componentDeps.dependencies || []
    const npmDepsList = componentDeps.npmDependencies || []

    // Process and install npm dependencies
    if (npmDepsList.length > 0) {
      spinner.text = `Installing npm dependencies: ${npmDepsList.join(', ')}`
      const installSuccess = await installDependencies(npmDepsList)
      if (!installSuccess) {
        spinner.fail(chalk.red(`✗ Failed to install dependencies for "${registryComponentName}"`))
        return { success: false }
      }
    }

    // Find component information via GitHub API
    spinner.text = `Searching for component "${registryComponentName}" in repository...`
    
    // Try both original and normalized names
    const componentInfo = await findComponentViaAPI(repoInfo, registryComponentName, config) ||
                         await findComponentViaAPI(repoInfo, componentName, config) ||
                         await findComponentViaAPI(repoInfo, normalizedComponentName, config)
    
    if (!componentInfo) {
      spinner.fail(chalk.red(`✗ Component "${registryComponentName}" not found in the repository`))
      return { success: false }
    }

    // Download the component files
    spinner.text = `Downloading component "${componentName}" from GitHub...`
    const componentPath = await downloadComponentFiles(repoInfo, componentInfo, componentName, config)
    if (!componentPath) {
      spinner.fail(chalk.red(`✗ Failed to download component "${componentName}"`))
      return { success: false }
    }

    spinner.succeed(chalk.green(`✓ Successfully downloaded component "${componentName}"`))
    
    // Process component dependencies recursively
    if (componentDepsList.length > 0) {
      console.log(chalk.cyan(`\nProcessing dependencies for "${registryComponentName}": ${componentDepsList.join(', ')}`))
      
      for (const dep of componentDepsList) {
        const normalizedDep = normalizeComponentName(dep)
        // Skip if already processed
        if (processedComponents.has(normalizedDep.toLowerCase())) {
          console.log(chalk.gray(`✓ Dependency "${dep}" already processed`))
          continue
        }
        
        const depResult = await fetchComponent(dep, config, processedComponents)
        if (!depResult.success) {
          console.log(chalk.yellow(`⚠️  Warning: Failed to process dependency "${dep}"`))
        }
      }
    }

    return {
      success: true,
      componentType,
      localPath: componentPath,
      dependencies: npmDepsList,
      componentDependencies: componentDepsList
    }

    if (!componentInfo) {
      spinner.fail(chalk.red(`Component "${componentName}" not found`))
      return { success: false }
    }

    spinner.text = `Found ${componentName} in ${componentInfo.type}. Downloading files...`

    // Download component files
    const localPath = await downloadComponentFiles(repoInfo, componentInfo, componentName, config)

    let dependencies = []
    let componentDependencies = []

    if (registry) {
      const registryDeps = getComponentDependencies(componentName, componentInfo.type, registry)
      dependencies = registryDeps.npmDependencies
      componentDependencies = registryDeps.dependencies
      console.log(
        chalk.cyan(`📋 Using registry dependencies for ${componentName}: ${componentDependencies.join(", ")}`),
      )
    } else {
      dependencies = await extractComponentDependencies(localPath)
      componentDependencies = await extractDesignSystemDependencies(localPath, config)
    }

    spinner.succeed(chalk.green(`Component "${componentName}" fetched successfully`))

    if (componentDependencies.length > 0) {
      console.log(chalk.cyan(`\nFound component dependencies: ${componentDependencies.join(", ")}`))

      for (const depComponent of componentDependencies) {
        console.log(chalk.gray(`\nProcessing dependency: ${depComponent}`))
        const depResult = await fetchComponent(depComponent, config, processedComponents)

        if (!depResult.success && !depResult.alreadyExists) {
          console.log(chalk.yellow(`⚠️  Could not fetch dependency: ${depComponent}`))
        }
      }
    }

    return {
      success: true,
      componentType: componentInfo.type,
      localPath,
      dependencies,
      componentDependencies,
    }
  } catch (error) {
    spinner.fail(chalk.red(`Failed to fetch component: ${error.message}`))
    console.error(chalk.red("Full error details:"), error)
    return { success: false }
  }
}

/**
 * Lists all available components in the repository using GitHub API
 * @param {Object} config - Configuration object
 * @returns {Promise<{success: boolean, components?: Object}>}
 */
export async function listComponents(config) {
  const spinner = ora("Fetching component list...").start()

  try {
    const repoInfo = parseGitHubUrl(config.registry)
    if (!repoInfo) {
      spinner.fail(chalk.red("Invalid GitHub repository URL"))
      return { success: false }
    }

    console.log(chalk.blue(`\nFetching from: ${repoInfo.owner}/${repoInfo.repo}`))
    console.log(chalk.cyan("Configuration paths:"))
    console.log(chalk.cyan(`  atoms: ${config.components.atoms}`))
    console.log(chalk.cyan(`  molecules: ${config.components.molecules}`))
    console.log(chalk.cyan(`  organisms: ${config.components.organisms}`))

    const components = {
      atoms: [],
      molecules: [],
      organisms: [],
    }

    console.log(chalk.cyan("\nScanning for components:"))

    const headers = getGitHubHeaders()

    for (const [type, relativePath] of Object.entries(config.components)) {
      console.log(chalk.cyan(`\nChecking ${type} at: ${relativePath}`))

      try {
        // Try main branch first, then master
        const branches = ["main", "master"]
        let contents = null
        let usedBranch = null

        for (const branch of branches) {
          const apiUrl = `https://api.github.com/repos/${repoInfo.owner}/${repoInfo.repo}/contents/${relativePath}?ref=${branch}`
          console.log(chalk.gray(`  Trying branch: ${branch}`))
          console.log(chalk.gray(`  API URL: ${apiUrl}`))

          const response = await fetch(apiUrl, { headers })

          if (response.ok) {
            contents = await response.json()
            usedBranch = branch
            console.log(chalk.green(`✓ Found directory on branch: ${branch}`))
            break
          } else {
            console.log(chalk.yellow(`  Branch ${branch}: ${response.status} ${response.statusText}`))

            // Log the error response for debugging
            try {
              const errorData = await response.json()
              console.log(chalk.gray(`  Error details: ${errorData.message}`))
            } catch (e) {
              // Ignore JSON parsing errors
            }
          }
        }

        if (!contents) {
          console.log(chalk.red(`✗ Directory not found on any branch: ${relativePath}`))
          continue
        }

        console.log(chalk.green(`✓ Found ${contents.length} items in ${type} (branch: ${usedBranch})`))

        for (const item of contents) {
          if (item.type === "dir") {
            console.log(chalk.blue(`  📁 Directory: ${item.name}`))
            components[type].push(item.name)
          } else if (item.type === "file" && item.name.match(/\.(tsx?|jsx?)$/)) {
            const componentName = path.basename(item.name, path.extname(item.name))
            console.log(chalk.green(`  📄 Component file: ${item.name} -> ${componentName}`))
            components[type].push(componentName)
          }
        }
      } catch (error) {
        console.log(chalk.red(`Error checking ${type}: ${error.message}`))
        console.log(chalk.gray(`Full error:`, error))
      }
    }

    console.log(chalk.cyan("\nComponents found:"))
    for (const [type, comps] of Object.entries(components)) {
      console.log(chalk.cyan(`  ${type}: ${comps.length} components`))
      if (comps.length > 0) {
        console.log(chalk.gray(`    ${comps.slice(0, 5).join(", ")}${comps.length > 5 ? "..." : ""}`))
      }
    }

    const totalComponents = Object.values(components).flat().length
    if (totalComponents > 0) {
      spinner.succeed(chalk.green("Component list fetched successfully"))
    } else {
      spinner.warn(chalk.yellow("No components found - check repository structure"))
    }

    return {
      success: true,
      components,
    }
  } catch (error) {
    spinner.fail(chalk.red(`Failed to fetch component list: ${error.message}`))
    console.error(chalk.red("Error details:"), error)
    return { success: false }
  }
}

/**
 * Finds a component using GitHub API
 * @param {Object} repoInfo - {owner, repo}
 * @param {string} componentName - Name of the component
 * @param {Object} config - Configuration object
 * @returns {Promise<{type: string, path: string, isFile: boolean} | null>}
 */
async function findComponentViaAPI(repoInfo, componentName, config) {
  const componentTypes = ["atoms", "molecules", "organisms"]
  const headers = getGitHubHeaders()

  for (const type of componentTypes) {
    const typePath = config.components[type]
    console.log(chalk.cyan(`Checking ${type} at: ${typePath}`))

    try {
      const branches = ["main", "master"]
      let contents = null

      for (const branch of branches) {
        const apiUrl = `https://api.github.com/repos/${repoInfo.owner}/${repoInfo.repo}/contents/${typePath}?ref=${branch}`
        const response = await fetch(apiUrl, { headers })

        if (response.ok) {
          contents = await response.json()
          console.log(chalk.green(`✓ Found ${contents.length} items in ${type} (branch: ${branch})`))
          break
        }
      }

      if (!contents) {
        console.log(chalk.yellow(`Directory ${typePath} not found on any branch`))
        continue
      }

      // Look for component as directory or file
      for (const item of contents) {
        // Check if it's a directory with the component name
        if (item.type === "dir" && item.name.toLowerCase() === componentName.toLowerCase()) {
          return {
            type,
            path: item.path,
            isFile: false,
          }
        }

        // Check if it's a file with the component name
        const fileName = path.basename(item.name, path.extname(item.name))
        if (item.type === "file" && fileName.toLowerCase() === componentName.toLowerCase()) {
          return {
            type,
            path: item.path,
            isFile: true,
          }
        }
      }
    } catch (error) {
      console.log(chalk.red(`Error checking ${type}: ${error.message}`))
    }
  }

  return null
}

/**
 * Processes component content to update import paths and fix common issues
 * @param {string} content - The component content
 * @param {string} componentType - The type of component (atoms, molecules, organisms)
 * @returns {string} - The processed content
 */
function processComponentContent(content, componentType) {
  // Update @/lib/utils imports to use relative path
  let processed = content.replace(
    /from ['"]@\/lib\/utils['"]/g,
    `from "../../lib/utils"`
  )

  // Ensure consistent line endings
  processed = processed.replace(/\r\n/g, '\n')

  return processed
}

/**
 * Downloads component files from GitHub
 * @param {Object} repoInfo - {owner, repo}
 * @param {Object} componentInfo - Component information
 * @param {string} componentName - Name of the component
 * @param {Object} config - Configuration object
 * @returns {Promise<string>} - Local path where component was saved
 */
/**
 * Copies the utils.ts file to the target project's lib directory
 * @param {string} targetLibPath - Path to the target project's lib directory
 */
async function copyUtilsFile(targetLibPath) {
  try {
    // Ensure the target lib directory exists
    await fs.ensureDir(targetLibPath)
    
    // Get the directory of the current module
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    
    // Path to our local utils.ts file (relative to this file's location)
    const sourceUtilsPath = path.resolve(__dirname, '../../lib/utils.ts');
    const targetUtilsPath = path.join(targetLibPath, 'utils.ts');
    
    // Check if the file exists in our package
    const utilsExists = await fs.pathExists(sourceUtilsPath);
    
    if (utilsExists) {
      // Check if the file already exists in the target
      const targetExists = await fs.pathExists(targetUtilsPath);
      
      if (!targetExists) {
        // Read the source file content
        let content = await fs.readFile(sourceUtilsPath, 'utf8');
        
        // Ensure the target directory exists
        await fs.ensureDir(path.dirname(targetUtilsPath));
        
        // Write the file to the target location
        await fs.writeFile(targetUtilsPath, content, 'utf8');
        console.log(chalk.green('✓ Copied utils.ts to lib directory'));
      } else {
        console.log(chalk.yellow('ℹ utils.ts already exists in lib directory'));
      }
    } else {
      console.log(chalk.yellow(`ℹ Warning: utils.ts not found at ${sourceUtilsPath}`));
    }
  } catch (error) {
    console.error(chalk.red(`❌ Error copying utils.ts: ${error.message}`));
    console.error(error.stack);
  }
}

/**
 * Downloads component files from GitHub
 * @param {Object} repoInfo - {owner, repo}
 * @param {Object} componentInfo - Component information
 * @param {string} componentName - Name of the component
 * @param {Object} config - Configuration object
 * @returns {Promise<string>} - Local path where component was saved
 */
async function downloadComponentFiles(repoInfo, componentInfo, componentName, config) {
  const localPath = path.join(process.cwd(), config.path, componentInfo.type)
  await fs.ensureDir(localPath)

  // Ensure the lib directory exists in the target project
  const targetLibPath = path.join(process.cwd(), 'lib')
  await copyUtilsFile(targetLibPath)

  const headers = getGitHubHeaders()
  const processedFiles = new Set()

  if (componentInfo.isFile) {
    // Download single file directly to type folder
    const fileUrl = `https://api.github.com/repos/${repoInfo.owner}/${repoInfo.repo}/contents/${componentInfo.path}`
    const response = await fetch(fileUrl, { headers })
    const fileData = await response.json()

    let content = Buffer.from(fileData.content, "base64").toString("utf8")
    const fileName = path.basename(componentInfo.path)
    
    // Process the file content
    content = processComponentContent(content, componentInfo.type)
    
    const filePath = path.join(localPath, fileName)
    await fs.writeFile(filePath, content)
    processedFiles.add(filePath)

    console.log(chalk.green(`✓ Downloaded: ${fileName}`))
  } else {
    // Download directory contents directly to type folder
    await downloadDirectory(repoInfo, componentInfo.path, localPath, headers, processedFiles, componentInfo.type)
  }

  return localPath
}

/**
 * Recursively downloads a directory from GitHub
 * @param {Object} repoInfo - {owner, repo}
 * @param {string} remotePath - Remote directory path
 * @param {string} localPath - Local directory path (type folder)
 * @param {Object} headers - Request headers with authentication
 * @param {Set} processedFiles - Set to track processed files
 * @param {string} componentType - Type of component (atoms, molecules, organisms)
 */
async function downloadDirectory(repoInfo, remotePath, localPath, headers, processedFiles = new Set(), componentType) {
  const dirUrl = `https://api.github.com/repos/${repoInfo.owner}/${repoInfo.repo}/contents/${remotePath}`
  const response = await fetch(dirUrl, { headers })
  const files = await response.json()

  for (const file of files) {
    if (file.type === 'file') {
      const fileResponse = await fetch(file.download_url, { headers })
      let content = await fileResponse.text()
      const filePath = path.join(localPath, file.name)
      
      // Process the file content
      content = processComponentContent(content, componentType)
      
      await fs.ensureDir(path.dirname(filePath))
      await fs.writeFile(filePath, content)
      
      if (processedFiles) {
        processedFiles.add(filePath)
      }
      
      console.log(chalk.green(`✓ Downloaded: ${file.name}`))
    } else if (file.type === 'dir') {
      const newLocalPath = path.join(localPath, file.name)
      await fs.ensureDir(newLocalPath)
      await downloadDirectory(repoInfo, file.path, newLocalPath, headers, processedFiles, componentType)
    }
  }
}

/**
 * Parses GitHub repository URL to extract owner and repo name
 * @param {string} url - GitHub repository URL
 * @returns {Object|null} - {owner, repo} or null if invalid
 */
function parseGitHubUrl(url) {
  const match = url.match(/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?(?:\/|$)/)
  if (!match) return null

  return {
    owner: match[1],
    repo: match[2],
  }
}

/**
 * Extracts dependencies from all component files
 * @param {string} componentPath - Path to the component directory
 * @returns {Promise<string[]>} - Array of dependency names
 */
async function extractComponentDependencies(componentPath) {
  const dependencies = new Set()

  async function processFile(filePath) {
    const stat = await fs.stat(filePath)

    if (stat.isDirectory()) {
      const items = await fs.readdir(filePath)
      for (const item of items) {
        await processFile(path.join(filePath, item))
      }
    } else if (filePath.match(/\.(js|jsx|ts|tsx)$/)) {
      const content = await fs.readFile(filePath, "utf8")
      const fileDeps = extractImportDependencies(content)
      fileDeps.forEach((dep) => dependencies.add(dep))
    }
  }

  await processFile(componentPath)
  return Array.from(dependencies)
}

/**
 * Extracts import dependencies from file content
 * @param {string} content - File content
 * @returns {string[]} - Array of package names
 */
function extractImportDependencies(content) {
  const dependencies = new Set()
  const importRegex = /import\s+.*?\s+from\s+['"]([^'"]+)['"]/g

  let match
  while ((match = importRegex.exec(content)) !== null) {
    const importPath = match[1]

    // Skip relative imports, built-in modules, and common React/Next.js imports
    if (!importPath.startsWith(".") && !importPath.startsWith("/") && !isBuiltinOrCommonModule(importPath)) {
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
 * Checks if a module is built-in or commonly available
 * @param {string} moduleName
 * @returns {boolean}
 */
function isBuiltinOrCommonModule(moduleName) {
  const commonModules = [
    // Node.js built-ins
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
    // Common React/Next.js modules that are usually available
    "react",
    "react-dom",
    "next",
  ]

  return commonModules.some((mod) => moduleName === mod || moduleName.startsWith(`${mod}/`))
}

/**
 * Finds if a component already exists locally
 * @param {string} componentName - Name of the component
 * @param {Object} config - Configuration object
 * @returns {Promise<{type: string, path: string} | null>}
 */
async function findExistingComponentLocally(componentName, config) {
  const componentTypes = ["atoms", "molecules", "organisms"]

  for (const type of componentTypes) {
    const componentPath = path.join(process.cwd(), config.path, type, componentName)

    if (await fs.pathExists(componentPath)) {
      return {
        type,
        path: componentPath,
      }
    }
  }

  return null
}

/**
 * Extracts design system component dependencies from component files
 * @param {string} componentPath - Path to the component directory
 * @param {Object} config - Configuration object
 * @returns {Promise<string[]>} - Array of component names that this component depends on
 */
async function extractDesignSystemDependencies(componentPath, config) {
  const componentDependencies = new Set()

  console.log(chalk.cyan(`\n🔍 Analyzing dependencies in: ${componentPath}`))

  async function processFile(filePath) {
    const stat = await fs.stat(filePath)

    if (stat.isDirectory()) {
      const items = await fs.readdir(filePath)
      for (const item of items) {
        await processFile(path.join(filePath, item))
      }
    } else if (filePath.match(/\.(js|jsx|ts|tsx)$/)) {
      console.log(chalk.gray(`  📄 Processing file: ${path.basename(filePath)}`))
      const content = await fs.readFile(filePath, "utf8")

      console.log(chalk.gray(`  📝 File content preview (first 200 chars):`))
      console.log(chalk.gray(`     ${content.substring(0, 200)}...`))

      const fileDeps = extractDesignSystemImports(content, config)
      console.log(chalk.cyan(`  🔗 Found dependencies in ${path.basename(filePath)}: [${fileDeps.join(", ")}]`))

      fileDeps.forEach((dep) => componentDependencies.add(dep))
    }
  }

  await processFile(componentPath)

  console.log(chalk.cyan(`\n📦 All detected dependencies: [${Array.from(componentDependencies).join(", ")}]`))

  const missingDependencies = []
  for (const dep of componentDependencies) {
    const existsLocally = await findExistingComponentLocally(dep, config)
    if (!existsLocally) {
      console.log(chalk.yellow(`  ❌ Missing: ${dep}`))
      missingDependencies.push(dep)
    } else {
      console.log(chalk.green(`  ✅ Already exists: ${dep} (${existsLocally.type})`))
    }
  }

  console.log(chalk.cyan(`\n🎯 Dependencies to install: [${missingDependencies.join(", ")}]`))
  return missingDependencies
}

/**
 * Extracts design system component imports from file content
 * @param {string} content - File content
 * @param {Object} config - Configuration object
 * @returns {string[]} - Array of component names
 */
function extractDesignSystemImports(content, config) {
  const componentDependencies = new Set()

  console.log(chalk.gray(`    🔍 Looking for imports...`))

  const importRegex = /import\s+(?:{([^}]*)}|\w+|\*\s+as\s+\w+)\s+from\s+['"]([^'"]+)['"]/g

  let match
  while ((match = importRegex.exec(content)) !== null) {
    const importedItems = match[1] // Named imports like { Button, Card }
    const importPath = match[2]

    console.log(chalk.gray(`    📥 Found import: ${match[0]}`))
    console.log(chalk.gray(`       Items: ${importedItems || "default"}, Path: ${importPath}`))

    if (importPath.includes("@/components/") || importPath.includes("../") || importPath.includes("./")) {
      console.log(chalk.blue(`    ✓ Design system import detected`))

      // Handle named imports like { Button, Card, Input }
      if (importedItems) {
        const namedImports = importedItems.split(",").map((item) => item.trim().replace(/\s+as\s+\w+/, ""))
        console.log(chalk.gray(`       Named imports: [${namedImports.join(", ")}]`))

        namedImports.forEach((importName) => {
          const cleanName = importName.trim()
          if (cleanName && cleanName[0] === cleanName[0].toUpperCase() && cleanName.length > 1) {
            console.log(chalk.green(`       ➕ Adding component: ${cleanName}`))
            componentDependencies.add(cleanName)
          }
        })
      }

      if (importPath.includes("../") || importPath.includes("./")) {
        // Extract component name from relative paths like "../atoms/Button" or "./molecules/Card"
        const pathParts = importPath.split("/")
        const lastPart = pathParts[pathParts.length - 1]

        // Check if the last part looks like a component name (starts with capital letter)
        if (lastPart && lastPart[0] === lastPart[0].toUpperCase() && lastPart.length > 1) {
          console.log(chalk.green(`       ➕ Adding component from relative path: ${lastPart}`))
          componentDependencies.add(lastPart)
        }

        // Also check if path contains atoms/molecules/organisms structure
        const atomsIndex = pathParts.findIndex((part) => part === "atoms")
        const moleculesIndex = pathParts.findIndex((part) => part === "molecules")
        const organismsIndex = pathParts.findIndex((part) => part === "organisms")

        const typeIndex = Math.max(atomsIndex, moleculesIndex, organismsIndex)
        if (typeIndex !== -1 && typeIndex < pathParts.length - 1) {
          const componentName = pathParts[typeIndex + 1]
          if (componentName && componentName[0] === componentName[0].toUpperCase()) {
            console.log(chalk.green(`       ➕ Adding component from atomic path: ${componentName}`))
            componentDependencies.add(componentName)
          }
        }
      }

      // Handle @/components/ imports
      if (importPath.includes("@/components/")) {
        const pathParts = importPath.split("/")
        const componentIndex = pathParts.findIndex((part) => part === "components")

        if (componentIndex !== -1 && componentIndex < pathParts.length - 2) {
          const componentType = pathParts[componentIndex + 1] // atoms, molecules, organisms
          const componentName = pathParts[componentIndex + 2]

          if (["atoms", "molecules", "organisms"].includes(componentType) && componentName) {
            const capitalizedName = componentName.charAt(0).toUpperCase() + componentName.slice(1)
            console.log(chalk.green(`       ➕ Adding component from @/components path: ${capitalizedName}`))
            componentDependencies.add(capitalizedName)
          }
        }
      }
    } else {
      console.log(chalk.gray(`    ⏭️  Skipping non-design-system import`))
    }
  }

  const htmlElements = new Set([
    "div",
    "span",
    "p",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "img",
    "a",
    "button",
    "input",
    "form",
    "section",
    "article",
    "header",
    "footer",
    "nav",
    "main",
    "aside",
    "ul",
    "li",
    "ol",
    "table",
    "tr",
    "td",
    "th",
    "tbody",
    "thead",
    "tfoot",
  ])

  const externalComponents = new Set([
    "React",
    "Component",
    "Fragment",
    "Suspense",
    "ErrorBoundary",
    "Link",
    "Image",
    "Head",
    "Script",
    "Router",
    "Route",
    "Switch",
    "Redirect",
  ])

  const filteredDeps = Array.from(componentDependencies).filter(
    (dep) => !htmlElements.has(dep.toLowerCase()) && !externalComponents.has(dep),
  )

  console.log(chalk.gray(`    🎯 Final filtered dependencies: [${filteredDeps.join(", ")}]`))
  return filteredDeps
}

/**
 * Loads the component registry from registry.json
 * @returns {Promise<Object>} - Registry object
 */
async function loadRegistry() {
  const __filename = fileURLToPath(import.meta.url)
  const __dirname = path.dirname(__filename)
  
  // First, look for registry.json in the project root
  let registryPath = path.resolve(process.cwd(), "registry.json")
  console.log(chalk.cyan(`🔍 Looking for registry at: ${registryPath}`))

  try {
    // Check if registry exists in project root
    let exists = await fs.pathExists(registryPath)
    
    // If not found in project root, try to find it in the package directory
    if (!exists) {
      console.log(chalk.yellow(`⚠️  Registry file not found at: ${registryPath}`))
      
      // Try to find registry.json in the package directory
      const packageRegistryPath = path.resolve(__dirname, '../../registry.json')
      console.log(chalk.cyan(`🔍 Looking for registry in package at: ${packageRegistryPath}`))
      
      exists = await fs.pathExists(packageRegistryPath)
      if (exists) {
        registryPath = packageRegistryPath
        console.log(chalk.green(`✅ Found registry in package directory`))
      } else {
        console.log(chalk.yellow('⚠️  Registry file not found in package directory'))
        return null
      }
    }

    // Read and parse the registry file
    const registryContent = await fs.readFile(registryPath, "utf8")
    const registry = JSON.parse(registryContent)
    console.log(chalk.green(`✅ Registry loaded successfully with ${Object.keys(registry).length} component types`))
    
    // Copy the registry to the project root if it's not already there
    const projectRegistryPath = path.resolve(process.cwd(), "registry.json")
    if (registryPath !== projectRegistryPath) {
      await fs.copy(registryPath, projectRegistryPath)
      console.log(chalk.green(`✅ Copied registry to project root: ${projectRegistryPath}`))
    }
    
    return registry
  } catch (error) {
    console.log(chalk.red(`❌ Error loading registry: ${error.message}`))
    console.log(chalk.yellow("⚠️  Using dynamic dependency detection instead"))
    return null
  }
}

/**
 * Finds the type of a component in the registry
 * @param {string} componentName - Name of the component to find
 * @param {Object} registry - The registry object
 * @returns {string|null} - The component type (atoms, molecules, organisms) or null if not found
 */
function findComponentType(componentName, registry) {
  if (!registry) return null
  
  const types = ['atoms', 'molecules', 'organisms']
  for (const type of types) {
    if (registry[type] && registry[type][componentName]) {
      return type
    }
  }
  return null
}

/**
 * Finds the exact component name in the registry (case-insensitive)
 * @param {string} componentName - Name of the component to find
 * @param {Object} registry - The registry object
 * @returns {string|null} - The exact component name as it appears in the registry, or null if not found
 */
function findComponentNameInRegistry(componentName, registry) {
  if (!registry || !componentName) return null
  
  const types = ['atoms', 'molecules', 'organisms']
  const lowerCaseName = componentName.toLowerCase()
  
  for (const type of types) {
    if (!registry[type]) continue
    
    const componentNames = Object.keys(registry[type])
    for (const name of componentNames) {
      if (name.toLowerCase() === lowerCaseName) {
        return name
      }
    }
  }
  return null
}

/**
 * Gets component dependencies from registry
 * @param {string} componentName - Name of the component
 * @param {string} componentType - Type of component (atoms, molecules, organisms)
 * @param {Object} registry - Registry object
 * @returns {Object} - {dependencies: string[], npmDependencies: string[]}
 */
function getComponentDependencies(componentName, componentType, registry) {
  if (!registry || !componentType) {
    return { dependencies: [], npmDependencies: [] }
  }
  
  const typeRegistry = registry[componentType]
  if (!typeRegistry) return { dependencies: [], npmDependencies: [] }

  const component = typeRegistry[componentName]
  if (!component) return { dependencies: [], npmDependencies: [] }

  return {
    dependencies: Array.isArray(component.dependencies) ? component.dependencies : [],
    npmDependencies: Array.isArray(component.npmDependencies) ? component.npmDependencies : []
  }
}

/**
 * Gets GitHub API headers with authentication if available
 * @returns {Object} - Headers object
 */
function getGitHubHeaders() {
  const headers = {
    Accept: "application/vnd.github.v3+json",
    "User-Agent": "tibeb-design-system-cli",
  }

  const githubToken = process.env.REACT_APP_GITHUB_TOKEN || process.env.GH_TOKEN
  console.log(chalk.gray(`GitHub token................................: ${githubToken}`))
  if (githubToken) {
    headers["Authorization"] = `token ${githubToken}`
    console.log(chalk.green("🔑 Using GitHub authentication"))
  } else {
    console.log(chalk.yellow("⚠️  No GitHub token found - using unauthenticated requests (rate limited)"))
    console.log(chalk.cyan("💡 Set GITHUB_TOKEN environment variable to avoid rate limits"))
  }

  return headers
}
