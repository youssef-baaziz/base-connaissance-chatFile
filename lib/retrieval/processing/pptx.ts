import { FileItemChunk } from "@/types"
import { encode } from "gpt-tokenizer"
import { RecursiveCharacterTextSplitter } from "langchain/text_splitter"
import { CHUNK_OVERLAP, CHUNK_SIZE } from "."
import { ZipEntry } from "unzipit" // Import ZipEntry type

export const processPptxText = async (
  fullText: string
): Promise<FileItemChunk[]> => {
  console.log("Starting text splitting for PPTX content.")

  if (!fullText || fullText.trim() === "") {
    console.warn(
      "No text provided for PPTX processing. Returning empty chunks."
    )
    return []
  }

  try {
    // <--- ADD THIS TRY-CATCH BLOCK
    console.log(`CHUNK_SIZE: ${CHUNK_SIZE}, CHUNK_OVERLAP: ${CHUNK_OVERLAP}`)
    console.log(`fullText: ${fullText}`)
    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: CHUNK_SIZE,
      chunkOverlap: CHUNK_OVERLAP
    })

    const splitDocs = await splitter.createDocuments([fullText])
    console.log(`Text split into ${splitDocs.length} documents.`)

    const chunks: FileItemChunk[] = splitDocs.map(doc => ({
      content: doc.pageContent,
      tokens: encode(doc.pageContent).length
    }))
    console.log(`Generated ${chunks.length} FileItemChunks from PPTX text.`)

    return chunks
  } catch (error) {
    console.error("Error during text splitting in processPptxText:", error)
    // Re-throw with a more specific message if you want to differentiate
    throw new Error(
      "Failed to process presentation text due to splitting error."
    )
  }
}

export const processPresentation = async (entries: {
  [key: string]: ZipEntry
}): Promise<FileItemChunk[]> => {
  let fullText = ""

  try {
    console.log("Starting to process .pptx presentation")

    console.log(entries)
    const slidePromises = Object.keys(entries)
      .filter(
        fileName =>
          fileName.startsWith("ppt/slides/slide") && fileName.endsWith(".xml")
      )
      .map(async fileName => {
        console.log("Processing slide:", fileName)
        const slideXml = await entries[fileName].text()
        const slideText = extractTextFromXML(slideXml)
        console.log("Extracted text from slide:", slideText)
        return slideText
      })

    console.log("Slide promises:", slidePromises)
    console.log("Slide promises length:", slidePromises.length)
    slidePromises.forEach(async (slidePromise, index) => {
      slidePromise
        .then(slideText => {
          console.log(`Slide ${index + 1} text:`, slideText)
        })
        .catch(error => {
          console.error(`Error processing slide ${index + 1}:`, error)
        })
    })

    const slideTexts = await Promise.all(slidePromises)
    fullText = slideTexts.join(" ")
    console.log("Combined text from all slides")
  } catch (error) {
    console.error("Error processing presentation:", error)
    throw new Error("Failed to process presentation")
  }

  console.log("Starting text splitting process")
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: CHUNK_SIZE,
    chunkOverlap: CHUNK_OVERLAP
  })

  const splitDocs = await splitter.createDocuments([fullText])
  console.log("Text splitting completed")

  const chunks: FileItemChunk[] = splitDocs.map(doc => ({
    content: doc.pageContent,
    tokens: encode(doc.pageContent).length
  }))
  console.log("Created chunks from split documents")

  return chunks
}

function extractTextFromXML(xmlContent: string): string {
  console.log("Extracting text from XML content")
  const parser = new DOMParser()
  const xmlDoc = parser.parseFromString(xmlContent, "application/xml")
  const textElements = xmlDoc.getElementsByTagName("a:t")
  let extractedText = ""

  for (let i = 0; i < textElements.length; i++) {
    extractedText += textElements[i].textContent + " "
  }

  console.log("Extracted text from XML:", extractedText.trim())
  return extractedText.trim()
}
