import { encode } from "gpt-tokenizer"
import { RecursiveCharacterTextSplitter } from "langchain/text_splitter"
import { CHUNK_OVERLAP, CHUNK_SIZE } from "."
import { ZipEntry } from "unzipit" // Import ZipEntry type

// Define the structure for a file item chunk
interface FileItemChunk {
  content: string
  tokens: number
}

/**
 * Processes the full text extracted from a PPTX file into chunks.
 * This function uses RecursiveCharacterTextSplitter to break down the text
 * into smaller, manageable pieces, and then calculates the token count for each chunk.
 * @param fullText The complete text content extracted from the PPTX file.
 * @returns A promise that resolves to an array of FileItemChunk objects.
 */
export const processPptxText = async (
  fullText: string
): Promise<FileItemChunk[]> => {
  console.log("Starting text splitting for PPTX content.")

  // Check if fullText is provided and not just whitespace
  if (!fullText || fullText.trim() === "") {
    console.warn(
      "No text provided for PPTX processing. Returning empty chunks."
    )
    return []
  }

  try {
    console.log(`CHUNK_SIZE: ${CHUNK_SIZE}, CHUNK_OVERLAP: ${CHUNK_OVERLAP}`)
    console.log(`fullText: ${fullText.substring(0, 200)}...`) // Log first 200 chars for brevity

    // Initialize the text splitter with predefined chunk size and overlap
    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: CHUNK_SIZE,
      chunkOverlap: CHUNK_OVERLAP
    })

    // Create documents from the full text
    const splitDocs = await splitter.createDocuments([fullText])
    console.log(`Text split into ${splitDocs.length} documents.`)

    // Map the split documents to FileItemChunk format, encoding content to get token count
    const chunks: FileItemChunk[] = splitDocs.map(doc => ({
      content: doc.pageContent,
      tokens: encode(doc.pageContent).length // Calculate token count using gpt-tokenizer
    }))
    console.log(`Generated ${chunks.length} FileItemChunks from PPTX text.`)

    return chunks
  } catch (error) {
    console.error("Error during text splitting in processPptxText:", error)
    // Re-throw with a more specific message to indicate failure reason
    throw new Error(
      "Failed to process presentation text due to splitting error."
    )
  }
}

/**
 * Processes a .pptx presentation by extracting text from its XML entries
 * and then splitting that text into manageable chunks.
 * This function iterates through the zip entries, filters for slide XML files,
 * extracts text from each slide, combines it, and then chunks the combined text.
 * @param entries An object containing ZipEntry objects, typically from 'unzipit'.
 * @returns A promise that resolves to an array of FileItemChunk objects.
 */
export const processPresentation = async (entries: {
  [key: string]: ZipEntry
}): Promise<FileItemChunk[]> => {
  let fullText = ""

  try {
    console.log("Starting to process .pptx presentation")

    // Filter for slide XML files within the .pptx structure
    const slidePromises = Object.keys(entries)
      .filter(
        fileName =>
          fileName.startsWith("ppt/slides/slide") && fileName.endsWith(".xml")
      )
      .map(async fileName => {
        console.log("Processing slide:", fileName)
        const slideXml = await entries[fileName].text() // Read XML content of the slide
        const slideText = extractTextFromXML(slideXml) // Extract plain text from XML
        console.log("Extracted text from slide:", slideText.substring(0, 100)) // Log first 100 chars
        return slideText
      })

    console.log(`Found ${slidePromises.length} slide XML files.`)

    // Wait for all slide texts to be extracted and then join them
    const slideTexts = await Promise.all(slidePromises)
    fullText = slideTexts.join(" ") // Combine all slide texts with a space separator
    console.log("Combined text from all slides.")
  } catch (error) {
    console.error("Error processing presentation:", error)
    throw new Error("Failed to process presentation")
  }

  console.log("Starting text splitting process for combined PPTX text.")
  // Reuse the processPptxText function for chunking the combined text
  return processPptxText(fullText)
}

/**
 * Extracts plain text content from XML string of a PPTX slide.
 * This function parses the XML and looks for 'a:t' tags which typically contain text.
 * @param xmlContent The XML string of a single PPTX slide.
 * @returns The concatenated plain text extracted from the XML.
 */
function extractTextFromXML(xmlContent: string): string {
  console.log("Extracting text from XML content.")
  const parser = new DOMParser()
  const xmlDoc = parser.parseFromString(xmlContent, "application/xml")
  // Get all elements with the tag 'a:t' which typically hold text in PPTX XML
  const textElements = xmlDoc.getElementsByTagName("a:t")
  let extractedText = ""

  // Iterate through text elements and concatenate their text content
  for (let i = 0; i < textElements.length; i++) {
    extractedText += textElements[i].textContent + " "
  }

  const trimmedText = extractedText.trim()
  console.log("Extracted text from XML:", trimmedText.substring(0, 100)) // Log first 100 chars
  return trimmedText
}
