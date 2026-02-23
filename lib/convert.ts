// lib/utils/convert.ts

import { exec } from "child_process"
import { promisify } from "util"
import path from "path"
import fs from "fs"

// Promisify exec for easier async/await usage
const execAsync = promisify(exec)

// Function to convert PPT/PPTX to PDF using LibreOffice
export async function convertToPdf(inputFilePath: string): Promise<string> {
  const outputFilePath = inputFilePath.replace(/\.(ppt|pptx)$/, ".pdf")

  try {
    // Execute the conversion command
    await execAsync(
      `libreoffice --headless --convert-to pdf ${inputFilePath} --outdir ${path.dirname(inputFilePath)}`
    )

    // Check if the output file exists
    if (!fs.existsSync(outputFilePath)) {
      throw new Error("PDF conversion failed.")
    }

    return outputFilePath
  } catch (error) {
    console.error("Error converting file to PDF:", error)
    throw new Error("Failed to convert file to PDF.")
  }
}
