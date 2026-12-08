require "compress/zip"
require "digest/sha256"
require "file_utils"
require "random/secure"

USAGE = "Usage: crystal run tools/state-table.cr -- SERVER_JAR [--check]"
abort USAGE unless (ARGV.size == 1 || (ARGV.size == 2 && ARGV[1] == "--check")) && !ARGV[0].starts_with?('-')
check = ARGV[1]? == "--check"
source = File.expand_path("state-table/StateTable.java", __DIR__)

class Failure < Exception
end

Dir.mkdir(work = File.join(Dir.tempdir, "rosegold-state-table-#{Random::Secure.hex(16)}"), 0o700)
failure = nil
begin
  version = nil
  classpath = [] of String
  Compress::Zip::File.open(ARGV[0]) do |zip|
    {"versions", "libraries"}.each do |kind|
      list = zip["META-INF/#{kind}.list"]?.try(&.open(&.gets_to_end)) || raise Failure.new("#{ARGV[0]}: not a Minecraft server bundle")
      entries = list.lines.reject(&.empty?)
      raise Failure.new("#{ARGV[0]}: expected one bundled version") if kind == "versions" && entries.size != 1
      entries.each do |line|
        digest, name, relative = line.split('\t')
        raise Failure.new("Unexpected bundle entry #{relative}") if relative.starts_with?('/') || relative.split('/').includes?("..") || !relative.ends_with?(".jar")
        version = name if kind == "versions"
        target = File.join(work, kind, relative)
        Dir.mkdir_p(File.dirname(target))
        entry = zip["META-INF/#{kind}/#{relative}"]? || raise Failure.new("#{ARGV[0]}: missing #{relative}")
        File.open(target, "w") { |file| entry.open { |io| IO.copy(io, file) } }
        raise Failure.new("#{relative}: SHA-256 does not match the bundle") unless Digest::SHA256.new.file(target).final.hexstring == digest
        classpath << target
      end
    end
  end

  output = File.join(work, "states.json")
  status = Process.run("java", ["-cp", classpath.join(Process::PATH_DELIMITER), source, output],
    chdir: work, output: Process::Redirect::Close, error: Process::Redirect::Inherit)
  raise Failure.new("StateTable.java failed (#{status})") unless status.success?
  table = File.expand_path("states-#{version}.json", __DIR__)
  if check
    raise Failure.new("#{table} differs from #{ARGV[0]}") unless File.exists?(table) && File.read(table) == File.read(output)
    puts "#{table} matches"
  else
    File.write(table, File.read(output))
    puts "Wrote #{table}"
  end
rescue ex : Failure
  failure = ex
ensure
  FileUtils.rm_rf(work)
end
abort failure.message if failure
