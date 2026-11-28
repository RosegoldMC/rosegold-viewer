require "spec"
require "json"
require "../../src/rosegold_viewer/pack_index"

it "rejects mismatched manifest and pinned tags in check mode" do
  File.tempfile("pack-index-manifest", ".json") do |manifest|
    packs = RosegoldViewer::PackIndex::FILES.to_h { |(protocol, pack), hashes| {"#{protocol}/#{pack}", hashes} }
    manifest.print({version: 2, packs: packs}.to_json)
    manifest.flush
    tool = File.expand_path("../pack-index.cr", __DIR__)
    {
      ["--check"]       => "Usage: crystal run tools/pack-index.cr -- <rosegold-viewer-packs/manifest.json> <tag> [--check]",
      ["v1", "--check"] => "Pack tag v1 does not match manifest version 2",
      ["v2", "--check"] => "is stale; regenerate it",
    }.each do |args, message|
      errors = IO::Memory.new
      status = Process.run("crystal", ["run", tool, "--", manifest.path] + args, error: errors)
      status.success?.should be_false
      errors.to_s.should contain(message)
    end
  end
end
