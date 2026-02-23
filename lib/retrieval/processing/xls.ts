import { encode } from "gpt-tokenizer"
import { RecursiveCharacterTextSplitter } from "langchain/text_splitter"
import { CHUNK_OVERLAP, CHUNK_SIZE } from "."

interface FileItemChunk {
  content: string
  tokens: number
}

/**
 * Processes the full text extracted from an XLS file into chunks.
 * This function uses RecursiveCharacterTextSplitter to break down the text
 * into smaller, manageable pieces, and then calculates the token count for each chunk.
 * @param fullText The complete text content extracted from the XLS file.
 * @returns A promise that resolves to an array of FileItemChunk objects.
 */
export const processXlsText = async (
  fullText: string
): Promise<FileItemChunk[]> => {
  console.log("Starting text splitting for XLS content.")

  if (!fullText || fullText.trim() === "") {
    console.warn("No text provided for XLS processing. Returning empty chunks.")
    return []
  }

  try {
    console.log(`CHUNK_SIZE: ${CHUNK_SIZE}, CHUNK_OVERLAP: ${CHUNK_OVERLAP}`)
    console.log(`fullText: ${fullText.substring(0, 200)}...`)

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
    console.log(`Generated ${chunks.length} FileItemChunks from XLS text.`)

    return chunks
  } catch (error) {
    console.error("Error during text splitting in processXlsText:", error)
    throw new Error(
      "Failed to process spreadsheet text due to splitting error."
    )
  }
}
