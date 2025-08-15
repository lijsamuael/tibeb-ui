import fs from "fs-extra"
import path from "path"
import chalk from "chalk"
import inquirer from "inquirer"
import { readConfig } from "../utils/updateConfig.js"
import { fetchComponent, listComponents } from "../utils/fetchComponent.js"
import { installDependencies } from "../utils/installDeps.js"

/**
 * Add a component to the current project
 * @param {string} componentName - Name of the component to add
 * @param {Object} options - Command options
 */
export async function addCommand(componentName, options = {}) {
  if (!options.skipHeader) {
    console.log(chalk.blue.bold("🎨 Tibeb UI CLI"))
    console.log(chalk.gray(`Adding component: ${chalk.cyan(componentName)}\n`))
  }

  try {
    // Check if config exists
    const config = await readConfig()
    if (!config) {
      console.error(chalk.red("❌ No components.json found."))
      console.log(chalk.gray(`Run ${chalk.cyan("tibebui init")} to initialize the project first.`))
      return
    }

    // Validate component name
    if (!componentName || !componentName.trim()) {
      console.error(chalk.red("❌ Component name is required."))
      console.log(chalk.gray(`Usage: ${chalk.cyan("tibebui add <component-name>")}`))
      return
    }

    const existingComponent = await findExistingComponent(componentName, config)
    if (existingComponent && !options.force) {
      const { overwrite } = await inquirer.prompt([
        {
          type: "confirm",
          name: "overwrite",
          message: `Component "${componentName}" already exists in ${existingComponent.type}. Overwrite?`,
          default: false,
        },
      ])

      if (!overwrite) {
        console.log(chalk.yellow("Operation cancelled."))
        return
      }
    }

    // Fetch the component from the repository (this now handles dependencies automatically)
    const result = await fetchComponent(componentName, config)

    if (!result.success) {
      console.error(chalk.red(`❌ Failed to fetch component "${componentName}"`))
      console.log(chalk.gray("\nAvailable commands:"))
      console.log(chalk.gray(`  • ${chalk.cyan("tibebui list")} - Show all available components`))
      return
    }

    if (result.componentDependencies && result.componentDependencies.length > 0) {
      console.log(chalk.green(`\n✅ Automatically installed component dependencies:`))
      result.componentDependencies.forEach((dep) => {
        console.log(chalk.gray(`  • ${dep}`))
      })
    }

    // Install npm dependencies if any were found
    if (result.dependencies && result.dependencies.length > 0) {
      console.log(chalk.gray(`\nFound npm dependencies: ${result.dependencies.join(", ")}`))

      const { installDeps } = await inquirer.prompt([
        {
          type: "confirm",
          name: "installDeps",
          message: "Install missing npm dependencies?",
          default: true,
        },
      ])

      if (installDeps) {
        const success = await installDependencies(result.dependencies)
        if (!success) {
          console.log(chalk.yellow("⚠️  Some dependencies failed to install. You may need to install them manually."))
        }
      } else {
        console.log(chalk.yellow("⚠️  Dependencies not installed. Component may not work correctly."))
        console.log(chalk.gray(`Manual installation: npm install ${result.dependencies.join(" ")}`))
      }
    }

    // Success message
    console.log(chalk.green.bold(`\n✅ Component "${componentName}" added successfully!`))
    if (!result.alreadyExists) {
      console.log(chalk.gray(`Location: ${chalk.cyan(path.relative(process.cwd(), result.localPath))}`))
      console.log(chalk.gray(`Type: ${chalk.cyan(result.componentType)}`))
    }

    // Show usage example
    console.log(chalk.gray("\nUsage example:"))
    console.log(
      chalk.gray(
        `  ${chalk.cyan(`import { ${componentName} } from "./${path.relative(process.cwd(), result.localPath)}"`)}`,
      ),
    )
  } catch (error) {
    console.error(chalk.red(`\n❌ Failed to add component: ${error.message}`))
    process.exit(1)
  }
}

/**
 * Find if a component already exists locally
 * @param {string} componentName - Name of the component
 * @param {Object} config - Configuration object
 * @returns {Promise<{type: string, path: string} | null>}
 */
async function findExistingComponent(componentName, config) {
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
 * Add multiple components at once
 * @param {string[]} componentNames - Array of component names
 * @param {Object} options - Command options
 */
export async function addMultipleComponents(componentNames, options = {}) {
  console.log(chalk.blue.bold("🎨 Tibeb Design System CLI"))
  console.log(chalk.gray(`Adding ${componentNames.length} components...\n`))

  const results = {
    success: [],
    failed: [],
  }

  for (const componentName of componentNames) {
    console.log(chalk.gray(`\n--- Processing ${chalk.cyan(componentName)} ---`))

    try {
      // Use the single component add logic
      await addCommand(componentName, { ...options, skipHeader: true })
      results.success.push(componentName)
    } catch (error) {
      console.error(chalk.red(`Failed to add ${componentName}: ${error.message}`))
      results.failed.push(componentName)
    }
  }

  // Summary
  console.log(chalk.blue.bold("\n📊 Summary"))
  console.log(chalk.green(`✅ Successfully added: ${results.success.length} components`))
  if (results.success.length > 0) {
    results.success.forEach((name) => console.log(chalk.gray(`  • ${name}`)))
  }

  if (results.failed.length > 0) {
    console.log(chalk.red(`❌ Failed to add: ${results.failed.length} components`))
    results.failed.forEach((name) => console.log(chalk.gray(`  • ${name}`)))
  }
}

/**
 * Interactive component selection
 * @param {Object} options - Command options
 */
export async function interactiveAdd(options = {}) {
  console.log(chalk.blue.bold("🎨 Tibeb Design System CLI"))
  console.log(chalk.gray("Interactive component selection\n"))

  try {
    const config = await readConfig()
    if (!config) {
      console.error(chalk.red("❌ No components.json found."))
      console.log(chalk.gray(`Run ${chalk.cyan("tibebui init")} to initialize the project first.`))
      return
    }

    const result = await listComponents(config)

    if (!result.success) {
      console.error(chalk.red("❌ Failed to fetch component list"))
      return
    }

    // Create choices for inquirer
    const choices = []
    Object.entries(result.components).forEach(([type, components]) => {
      if (components.length > 0) {
        choices.push(new inquirer.Separator(`--- ${type.toUpperCase()} ---`))
        components.forEach((component) => {
          choices.push({
            name: `${component} (${type})`,
            value: component,
          })
        })
      }
    })

    if (choices.length === 0) {
      console.log(chalk.yellow("No components found in the registry."))
      return
    }

    const { selectedComponents } = await inquirer.prompt([
      {
        type: "checkbox",
        name: "selectedComponents",
        message: "Select components to add:",
        choices,
        validate: (input) => {
          if (input.length === 0) {
            return "Please select at least one component"
          }
          return true
        },
      },
    ])

    if (selectedComponents.length === 1) {
      await addCommand(selectedComponents[0], options)
    } else {
      await addMultipleComponents(selectedComponents, options)
    }
  } catch (error) {
    console.error(chalk.red(`\n❌ Interactive selection failed: ${error.message}`))
    process.exit(1)
  }
}
