#!/usr/bin/perl
use strict;
use warnings;
use JSON::PP;

my ($version, $model) = ('__VERSION__', 'claude-sonnet-5-5');
my $json = JSON::PP->new->canonical(1);
$| = 1;
my @argv = @ARGV;
if (grep { $_ eq '--version' || $_ eq '-v' } @argv) { print "$version (Claude Code)\n"; exit 0; }
if (@argv >= 2 && $argv[0] eq 'auth' && $argv[1] eq 'status') {
  print $json->encode({ loggedIn => JSON::PP::true, authMethod => 'claude.ai', apiProvider => 'firstParty', subscriptionType => 'max' }), "\n";
  exit 0;
}
if (($ENV{CLAUDECODE} // '') eq '1') { print STDERR "Error: Claude Code cannot be launched inside another Claude Code session.\n"; exit 1; }
unless (grep { $_ eq '-p' || $_ eq '--print' } @argv) { print STDERR "reviewer: only headless runs (-p)\n"; exit 1; }
my $prompt = do { local $/; <STDIN> } // '';
my $answer = $json->encode({ findings => [], summary => 'I found nothing to send back in this diff.' });
my $session = sprintf('%08x-0000-4000-8000-%012x', $$, time);
my $usage = { input_tokens => 4, cache_creation_input_tokens => 1200, cache_read_input_tokens => 9000, output_tokens => 640, service_tier => 'standard' };
print $json->encode({ type => 'system', subtype => 'init', cwd => '.', session_id => $session, model => $model, tools => ['Read', 'Grep', 'Glob'], mcp_servers => [],
  permissionMode => 'dontAsk', apiKeySource => 'none', claude_code_version => $version, output_style => 'default', uuid => $session }), "\n";
print $json->encode({ type => 'assistant', session_id => $session, parent_tool_use_id => undef, uuid => $session, message => {
  id => "msg_01dh2067$$", type => 'message', role => 'assistant', model => $model, content => [{ type => 'text', text => $answer }],
  stop_reason => 'end_turn', stop_sequence => undef, usage => $usage } }), "\n";
print $json->encode({ type => 'result', subtype => 'success', is_error => JSON::PP::false, duration_ms => 2100, duration_api_ms => 1900, num_turns => 1,
  result => $answer, session_id => $session, total_cost_usd => 0.0123, usage => $usage, permission_denials => [], uuid => $session,
  modelUsage => { $model => { inputTokens => 4, outputTokens => 640, cacheReadInputTokens => 9000, cacheCreationInputTokens => 1200, webSearchRequests => 0, costUSD => 0.0123, contextWindow => 200000 } } }), "\n";
exit 0;
