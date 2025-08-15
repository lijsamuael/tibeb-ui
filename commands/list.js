import chalk from "chalk"
import { readConfig } from "../utils/updateConfig.js"
import { listComponents } from "../utils/fetchComponent.js"

/**
 * List all available components from the registry
 * @param {Object} options - Command options
 */
export async function listCommand(options = {}) {
  console.log(chalk.blue.bold("🎨 Tibeb UI CLI"))
  console.log(chalk.gray("Available components from the registry\n"))

  try {
    // Check if config exists
    const config = await readConfig()
    if (!config) {
      console.error(chalk.red("❌ No components.json found."))
      console.log(chalk.gray(`Run ${chalk.cyan("tibebui init")} to initialize the project first.`))
      return
    }

    // Fetch components from registry
    const result = await listComponents(config)

    if (!result.success) {
      console.error(chalk.red("❌ Failed to fetch component list from registry"))
      console.log(chalk.gray(`Registry: ${chalk.cyan(config.registry)}`))
      return
    }

    // Display components grouped by type
    displayComponentList(result.components, options)

    // Show registry info
    console.log(chalk.gray(`\nRegistry: ${chalk.cyan(config.registry)}`))
    console.log(chalk.gray(`Local path: ${chalk.cyan(config.path)}`))

    // Show usage instructions
    console.log(chalk.gray("\nUsage:"))
    console.log(chalk.gray(`  ${chalk.cyan("tibebui add <component>")} - Add a specific component`))
    console.log(chalk.gray(`  ${chalk.cyan("tibebui add")} - Interactive component selection`))
  } catch (error) {
    console.error(chalk.red(`\n❌ Failed to list components: ${error.message}`))
    process.exit(1)
  }
}

/**
 * Display the component list in a formatted way
 * @param {Object} components - Components grouped by type
 * @param {Object} options - Display options
 */
function displayComponentList(components, options = {}) {
  const totalComponents = Object.values(components).reduce((sum, arr) => sum + arr.length, 0)

  if (totalComponents === 0) {
    console.log(chalk.yellow("No components found in the registry."))
    return
  }

  console.log(chalk.green(`Found ${totalComponents} components:\n`))

  // Display each component type
  Object.entries(components).forEach(([type, componentList]) => {
    if (componentList.length > 0) {
      displayComponentType(type, componentList, options)
    }
  })
}

/**
 * Display components for a specific type
 * @param {string} type - Component type (atoms, molecules, organisms)
 * @param {string[]} componentList - List of component names
 * @param {Object} options - Display options
 */
function displayComponentType(type, componentList, options = {}) {
  // Type header with icon
  const typeIcon = getTypeIcon(type)
  const typeColor = getTypeColor(type)

  console.log(typeColor.bold(`${typeIcon} ${type.toUpperCase()} (${componentList.length})`))

  if (options.detailed) {
    // Detailed view with descriptions (if available)
    componentList.forEach((component) => {
      console.log(`  ${chalk.cyan("•")} ${chalk.white(component)}`)
    })
  } else {
    // Compact view - show components in columns
    displayComponentsInColumns(componentList)
  }

  console.log() // Empty line between types
}

/**
 * Display components in a column layout
 * @param {string[]} components - List of component names
 */
function displayComponentsInColumns(components) {
  const maxWidth = 20
  const columns = 3
  const rows = Math.ceil(components.length / columns)

  for (let row = 0; row < rows; row++) {
    let line = "  "
    for (let col = 0; col < columns; col++) {
      const index = row + col * rows
      if (index < components.length) {
        const component = components[index]
        const paddedComponent = component.padEnd(maxWidth)
        line += chalk.cyan(paddedComponent)
      }
    }
    console.log(line.trimEnd())
  }
}

/**
 * Get icon for component type
 * @param {string} type - Component type
 * @returns {string}
 */
function getTypeIcon(type) {
  const icons = {
    atoms: "⚛️",
    molecules: "🧬",
    organisms: "🦠",
  }
  return icons[type] || "📦"
}

/**
 * Get color function for component type
 * @param {string} type - Component type
 * @returns {Function}
 */
function getTypeColor(type) {
  const colors = {
    atoms: chalk.blue,
    molecules: chalk.green,
    organisms: chalk.magenta,
  }
  return colors[type] || chalk.white
}

/**
 * List components with filtering options
 * @param {string} filter - Filter by component type or name
 * @param {Object} options - Command options
 */
export async function listWithFilter(filter, options = {}) {
  console.log(chalk.blue.bold("🎨 Tibeb UI CLI"))
  console.log(chalk.gray(`Filtering components: ${chalk.cyan(filter)}\n`))

  try {
    const config = await readConfig()
    if (!config) {
      console.error(chalk.red("❌ No components.json found."))
      console.log(chalk.gray(`Run ${chalk.cyan("tibebui init")} to initialize the project first.`))
      return
    }

    const result = await listComponents(config)

    if (!result.success) {
      console.error(chalk.red("❌ Failed to fetch component list from registry"))
      return
    }

    // Apply filter
    const filteredComponents = filterComponents(result.components, filter)

    if (Object.values(filteredComponents).every((arr) => arr.length === 0)) {
      console.log(chalk.yellow(`No components found matching "${filter}"`))
      console.log(chalk.gray(`\nTry: ${chalk.cyan("tibebui list")} to see all available components`))
      return
    }

    displayComponentList(filteredComponents, options)
  } catch (error) {
    console.error(chalk.red(`\n❌ Failed to filter components: ${error.message}`))
    process.exit(1)
  }
}

/**
 * Filter components based on type or name
 * @param {Object} components - All components
 * @param {string} filter - Filter string
 * @returns {Object} - Filtered components
 */
function filterComponents(components, filter) {
  const filterLower = filter.toLowerCase()
  const filtered = {
    atoms: [],
    molecules: [],
    organisms: [],
  }

  // If filter matches a type exactly, return only that type
  if (filtered.hasOwnProperty(filterLower)) {
    filtered[filterLower] = components[filterLower] || []
    return filtered
  }

  // Otherwise, filter by component name across all types
  Object.entries(components).forEach(([type, componentList]) => {
    filtered[type] = componentList.filter((component) => component.toLowerCase().includes(filterLower))
  })

  return filtered
}

/**
 * Show detailed information about installed components
 * @param {Object} options - Command options
 */
export async function listInstalledComponents(options = {}) {
  console.log(chalk.blue.bold("🎨 Tibeb UI CLI"))
  console.log(chalk.gray("Installed components in your project\n"))

  try {
    const config = await readConfig()
    if (!config) {
      console.error(chalk.red("❌ No components.json found."))
      return
    }

    const installedComponents = await getInstalledComponents(config)

    if (Object.values(installedComponents).every((arr) => arr.length === 0)) {
      console.log(chalk.yellow("No components installed yet."))
      console.log(chalk.gray(`\nRun ${chalk.cyan("tibebui add <component>")} to install components`))
      return
    }

    displayComponentList(installedComponents, options)
  } catch (error) {
    console.error(chalk.red(`\n❌ Failed to list installed components: ${error.message}`))
    process.exit(1)
  }
}

/**
 * Get list of installed components
 * @param {Object} config - Configuration object
 * @returns {Promise<Object>} - Installed components grouped by type
 */
async function getInstalledComponents(config) {
  const fs = await import("fs-extra")
  const path = await import("path")

  const installed = {
    atoms: [],
    molecules: [],
    organisms: [],
  }

  const basePath = path.join(process.cwd(), config.path)

  for (const type of Object.keys(installed)) {
    const typePath = path.join(basePath, type)

    if (await fs.pathExists(typePath)) {
      const items = await fs.readdir(typePath)

      for (const item of items) {
        const itemPath = path.join(typePath, item)
        const stat = await fs.stat(itemPath)

        if (stat.isDirectory()) {
          installed[type].push(item)
        }
      }
    }
  }

  return installed
}
