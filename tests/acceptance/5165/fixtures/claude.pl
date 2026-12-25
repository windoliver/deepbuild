#!/usr/bin/perl
use strict;
use warnings;
use Cwd qw(abs_path getcwd);
use Encode qw(decode);
use File::Basename qw(dirname);
use File::Find qw(find);
use JSON::PP;
use Time::HiRes qw(time);

my $VERSION = '__VERSION__';
my $NODE = '__NODE__';
my $MODEL = 'claude-haiku-5-5';
my $here = dirname(abs_path($0));

if (grep { $_ eq '--version' || $_ eq '-v' } @ARGV) { print "$VERSION (Claude Code)\n"; exit 0; }
unless (grep { $_ eq '-p' || $_ eq '--print' } @ARGV) {
  exec { $NODE } $NODE, "$here/played/claude", @ARGV or die "played claude: $!";
}

my $json = JSON::PP->new->canonical(1)->utf8(1);
$| = 1;
my $session = sprintf('%08x-5165-4165-8165-%012x', $$, int(time * 1000) % (16 ** 12));
my $serial = 0;
sub uid { $serial++; return "$session-$serial"; }
sub out { print STDOUT $json->encode($_[0]), "\n"; }
sub slurp { my ($path) = @_; open(my $f, '<', $path) or return ''; local $/; my $bytes = <$f>; close $f; return decode('UTF-8', $bytes // ''); }

my $prompt = do { local $/; decode('UTF-8', <STDIN> // '') };
my @files;
find({ no_chdir => 1, wanted => sub { push @files, $File::Find::name if -f $_ && @files < 5000 } }, '.');

out({ type => 'system', subtype => 'init', cwd => getcwd(), session_id => $session, model => $MODEL, tools => [], mcp_servers => [],
  permissionMode => 'dontAsk', apiKeySource => 'none', claude_code_version => $VERSION, uuid => uid() });
out({ type => 'system', subtype => 'given', session_id => $session, prompt => $prompt, argv => [map { decode('UTF-8', $_) } @ARGV], files => [sort @files], uuid => uid() });

my $text = slurp("$here/requests.json");
my $usage = { input_tokens => 12, cache_creation_input_tokens => 0, cache_read_input_tokens => 0, output_tokens => 7 };
out({ type => 'assistant', session_id => $session, parent_tool_use_id => undef, uuid => uid(), message => { id => 'msg_' . uid(), type => 'message', role => 'assistant',
  model => $MODEL, content => [{ type => 'text', text => $text }], stop_reason => 'end_turn', usage => $usage } });
out({ type => 'result', subtype => 'success', is_error => JSON::PP::false, duration_ms => 900, duration_api_ms => 800, num_turns => 1, result => $text,
  session_id => $session, total_cost_usd => 0.0123, usage => $usage, modelUsage => { $MODEL => { inputTokens => 12, outputTokens => 7, costUSD => 0.0123 } },
  permission_denials => [], uuid => uid() });
exit 0;
