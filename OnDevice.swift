// The system model runs locally. Never pass the user's prompt as a command argument.
import Foundation
import FoundationModels

struct Request: Decodable {
    let system: String
    let prompt: String
    let language: String
}

@main
struct OnDevice {
    static func main() async {
        guard #available(macOS 26.0, *) else { exit(2) }
        let model = SystemLanguageModel.default
        guard model.isAvailable else { exit(2) }
        if CommandLine.arguments.contains("--available") {
            print("ready")
            return
        }
        do {
            let input = try JSONDecoder().decode(Request.self, from: FileHandle.standardInput.readDataToEndOfFile())
            guard model.supportsLocale(Locale(identifier: input.language)) else { exit(3) }
            let session = LanguageModelSession(model: model, instructions: input.system)
            let output = try await session.respond(to: input.prompt, options: GenerationOptions(temperature: 0.25, maximumResponseTokens: 600))
            print(output.content)
        } catch {
            exit(4)
        }
    }
}
