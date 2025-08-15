import fs from "fs-extra"
import path from "path"
import chalk from "chalk"
import ora from "ora"
import inquirer from "inquirer"
import { fileURLToPath } from 'url'
import { detectPackageManager } from "../utils/detectPkgManager.js"
import { updateConfig, readConfig, getDefaultConfig } from "../utils/updateConfig.js"
import { installDependencies } from "../utils/installDeps.js"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

/**
 * Ensure the project is properly initialized
 * @returns {Promise<boolean>} - True if initialized, false otherwise
 */
export async function ensureInitialized() {
  const config = await readConfig()
  if (!config) {
    console.log(chalk.yellow('\n⚠️  Project not initialized. Please run `tibebui init` first.\n'))
    return false
  }
  return true
}

/**
 * Copy registry.json to the current working directory if it doesn't exist
 * @returns {Promise<boolean>} - True if registry exists or was copied, false otherwise
 */
export async function ensureRegistryFile() {
  const targetRegistryPath = path.resolve(process.cwd(), "registry.json")
  if (await fs.pathExists(targetRegistryPath)) {
    return true
  }

  const sourceRegistryPath = path.resolve(__dirname, '../../registry.json')
  if (await fs.pathExists(sourceRegistryPath)) {
    await fs.copy(sourceRegistryPath, targetRegistryPath)
    console.log(chalk.green('✓ Copied registry.json to project root'))
    return true
  }

  console.error(chalk.red('❌ Could not find registry.json'))
  return false
}

/**
 * Initialize the design system in the current project
 * @param {Object} options - Command options
 */
export async function initCommand(options = {}) {
  console.log(chalk.blue.bold("🎨 Tibeb UI CLI"))
  console.log(chalk.gray("Initializing design system in your project...\n"))

  try {
    // Check if config already exists
    const existingConfig = await readConfig()
    if (existingConfig && !options.force) {
      const { overwrite } = await inquirer.prompt([
        {
          type: "confirm",
          name: "overwrite",
          message: "components.json already exists. Do you want to overwrite it?",
          default: false,
        },
      ])

      if (!overwrite) {
        console.log(chalk.yellow("Initialization cancelled."))
        return
      }
    }

    // Ensure package.json exists
    const packageJsonPath = path.join(process.cwd(), "package.json")
    if (!(await fs.pathExists(packageJsonPath))) {
      console.log(chalk.yellow("⚠️  No package.json found in current directory"))
      await createBasicPackageJson()
    }

    // Get configuration preferences
    const config = await getConfigurationFromUser()

    // Create components.json
    const spinner = ora("Creating components.json...").start()
    await updateConfig(config)
    spinner.succeed(chalk.green("Created components.json"))

    // Create directory structure
    await createDirectoryStructure(config)

    // Copy registry file
    await ensureRegistryFile()

    // Install base dependencies
    const pkgManager = await detectPackageManager()
    await installBaseDependencies(pkgManager)

    console.log(chalk.green.bold("\n✅ Initialization complete!"))
    console.log(chalk.gray("\nNext steps:"))
    console.log(chalk.gray(`  • Run ${chalk.cyan("tibebui list")} to see available components`))
    console.log(chalk.gray(`  • Run ${chalk.cyan("tibebui add <component>")} to add a component`))
    console.log(chalk.gray(`  • Components will be installed to: ${chalk.cyan(config.path)}`))
  } catch (error) {
    console.error(chalk.red(`\n❌ Initialization failed: ${error.message}`))
    if (error.stack) {
      console.error(chalk.gray(error.stack.split('\n').slice(1).join('\n')))
    }
    process.exit(1)
  }
}

/**
 * Get configuration preferences from user
 * @returns {Promise<Object>}
 */
async function getConfigurationFromUser() {
  const defaultConfig = getDefaultConfig()

  const answers = await inquirer.prompt([
    {
      type: "input",
      name: "registry",
      message: "Registry URL:",
      default: defaultConfig.registry,
      validate: (input) => {
        if (!input.trim()) return "Registry URL is required"
        if (!input.startsWith("http")) return "Registry URL must start with http or https"
        return true
      },
    },
    {
      type: "input",
      name: "componentsPath",
      message: "Components installation path:",
      default: defaultConfig.path,
      validate: (input) => {
        if (!input.trim()) return "Components path is required"
        return true
      },
    },
    {
      type: "confirm",
      name: "customPaths",
      message: "Would you like to customize the component type paths?",
      default: false,
    },
  ])

  let componentPaths = defaultConfig.components

  if (answers.customPaths) {
    const pathAnswers = await inquirer.prompt([
      {
        type: "input",
        name: "atoms",
        message: "Atoms path in registry:",
        default: defaultConfig.components.atoms,
      },
      {
        type: "input",
        name: "molecules",
        message: "Molecules path in registry:",
        default: defaultConfig.components.molecules,
      },
      {
        type: "input",
        name: "organisms",
        message: "Organisms path in registry:",
        default: defaultConfig.components.organisms,
      },
    ])

    componentPaths = pathAnswers
  }

  return {
    registry: answers.registry,
    components: componentPaths,
    path: answers.componentsPath,
  }
}

/**
 * Create basic package.json file
 */
async function createBasicPackageJson() {
  const spinner = ora("Creating package.json...").start()

  const packageJson = {
    name: path.basename(process.cwd()),
    version: "1.0.0",
    description: "",
    main: "index.js",
    scripts: {
      test: 'echo "Error: no test specified" && exit 1',
    },
    keywords: [],
    author: "",
    license: "ISC",
  }

  await fs.writeJson("package.json", packageJson, { spaces: 2 })
  spinner.succeed(chalk.green("Created package.json"))
}

/**
 * Create directory structure for components
 * @param {Object} config - Configuration object
 */
async function createDirectoryStructure(config) {
  const spinner = ora("Creating directory structure...").start()

  const basePath = path.join(process.cwd(), config.path)

  // Create base components directory
  await fs.ensureDir(basePath)

  // Create subdirectories for each component type
  await fs.ensureDir(path.join(basePath, "atoms"))
  await fs.ensureDir(path.join(basePath, "molecules"))
  await fs.ensureDir(path.join(basePath, "organisms"))

  // Create a README file
  const readmeContent = `# Components

This directory contains components from the Tibeb Design System.

## Structure

- \`atoms/\` - Basic building blocks (buttons, inputs, etc.)
- \`molecules/\` - Simple combinations of atoms (forms, cards, etc.)
- \`organisms/\` - Complex combinations (headers, sections, etc.)

## Usage

Use the Tibeb UI CLI to add components:

\`\`\`bash
# List available components
tibeb list

# Add a component
tibebui add button

# Add a specific component type
tibebui add card --type molecules
\`\`\`

Components are automatically installed with their dependencies.
`

  await fs.writeFile(path.join(basePath, "README.md"), readmeContent)

  spinner.succeed(chalk.green("Created directory structure"))
}

/**
 * Install base dependencies that are commonly needed
 * @param {string} pkgManager - Package manager to use
 */
async function installBaseDependencies(pkgManager) {
  const baseDependencies = ["react", "react-dom"]

  // Check which dependencies are already installed
  const packageJsonPath = path.join(process.cwd(), "package.json")
  const packageJson = await fs.readJson(packageJsonPath)
  const installedDeps = {
    ...packageJson.dependencies,
    ...packageJson.devDependencies,
  }

  const missingDeps = baseDependencies.filter((dep) => !installedDeps[dep])

  if (missingDeps.length > 0) {
    console.log(chalk.gray(`\nInstalling base dependencies: ${missingDeps.join(", ")}`))

    const success = await installDependencies(missingDeps)
    if (!success) {
      console.log(chalk.yellow("⚠️  Some dependencies failed to install. You may need to install them manually."))
    }
  } else {
    console.log(chalk.gray("\n✅ All base dependencies are already installed"))
  }
}
