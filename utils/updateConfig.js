import fs from "fs-extra"
import path from "path"

const CONFIG_FILE = "components.json"

/**
 * Creates or updates the components.json config file
 * @param {Object} config - Configuration object
 */
export async function updateConfig(config) {
  const configPath = path.join(process.cwd(), CONFIG_FILE)
  await fs.writeJson(configPath, config, { spaces: 2 })
}

/**
 * Reads the components.json config file
 * @returns {Promise<Object|null>}
 */
export async function readConfig() {
  const configPath = path.join(process.cwd(), CONFIG_FILE)

  if (!(await fs.pathExists(configPath))) {
    return null
  }

  try {
    return await fs.readJson(configPath)
  } catch (error) {
    throw new Error(`Failed to read config file: ${error.message}`)
  }
}

/**
 * Gets the default configuration
 * @returns {Object}
 */
export function getDefaultConfig() {
  return {
    registry: "https://github.com/Dagi1995/Design-system-tibeb",
    components: {
      atoms: "design-system/src/components/atoms",
      molecules: "design-system/src/components/molecules",
      organisms: "design-system/src/components/organisms",
    },
    path: "./components",
  }
}
