#!/usr/bin/perl
use strict;
use warnings;
use JSON::PP;
use MIME::Base64 qw(decode_base64);
use IPC::Open2;
use POSIX qw(ceil);

my $VERSION = '__VERSION__';
my $wire = JSON::PP->new->utf8->canonical(1);
my $chars = JSON::PP->new->canonical(1);
my $PLANTED = $wire->decode(decode_base64('__PLANTED__'));
$| = 1;

sub out { print STDOUT $wire->encode($_[0]), "\n"; }
my $made = 0;
sub uid { $made++; return sprintf('%08x-%04x-4%03x-8%03x-%012x', $$, $made & 0xffff, $made & 0xfff, int(rand(4096)), int(rand(2**40))); }
sub report { out({ type => 'system', subtype => 'fake', report => $_[0], uuid => uid() }); }

my @argv = @ARGV;
if (grep { $_ eq '--version' || $_ eq '-v' } @argv) { print "$VERSION (Claude Code)\n"; exit 0; }
if (@argv >= 2 && $argv[0] eq 'auth' && $argv[1] eq 'status') {
  out({ loggedIn => JSON::PP::true, authMethod => 'claude.ai', apiProvider => 'firstParty', subscriptionType => 'max' });
  exit 0;
}

my %TAKES_VALUE = map { $_ => 1 } qw(--output-format --input-format --model --mcp-config --setting-sources --permission-mode --allowedTools
  --allowed-tools --disallowedTools --disallowed-tools --tools --settings --resume --session-id --add-dir --max-turns
  --append-system-prompt --system-prompt --fallback-model --permission-prompt-tool --agents --plugin-dir --json-schema);
my (%flag, @positional);
for (my $i = 0; $i < @argv; $i++) {
  my ($name, $value) = ($argv[$i], undef);
  if ($name =~ /^(--[^=]+)=(.*)$/s) { ($name, $value) = ($1, $2); }
  elsif ($TAKES_VALUE{$name}) { $value = $argv[++$i] // ''; }
  elsif ($name =~ /^-/) { $flag{$name} = 1; next; }
  else { push @positional, $name; next; }
  $flag{$name} = $value;
}
unless ($flag{'-p'} || $flag{'--print'}) { print STDERR "fake claude: only headless runs (-p) are modelled\n"; exit 1; }
my $prompt = '';
if (@positional) { $prompt = join(' ', @positional); } else { local $/; $prompt = <STDIN> // ''; }
my %ALIAS = (haiku => 'claude-haiku-5-5', sonnet => 'claude-sonnet-5-5', opus => 'claude-opus-5-5', fable => 'claude-fable-5-1');
my $asked = $flag{'--model'} // 'sonnet';
my $model = $ALIAS{$asked} // $asked;
my $session = uid();

my $config = eval { $wire->decode($flag{'--mcp-config'} // '{}') };
my %servers = %{ ref $config eq 'HASH' && ref $config->{mcpServers} eq 'HASH' ? $config->{mcpServers} : {} };
my $calls = 0;
sub rpc {
  my ($server, $method, $params) = @_;
  my $id = ++$calls;
  my $to = $server->{in};
  print $to $wire->encode({ jsonrpc => '2.0', id => $id, method => $method, params => $params // {} }), "\n";
  my $from = $server->{out};
  local $SIG{ALRM} = sub { die "timeout\n" };
  alarm 60;
  my $reply;
  while (my $line = <$from>) {
    my $message = eval { $wire->decode($line) };
    next unless ref $message eq 'HASH' && defined $message->{id} && $message->{id} eq $id;
    $reply = $message;
    last;
  }
  alarm 0;
  return $reply;
}
my ($reader, $reader_name, @started);
for my $name (sort keys %servers) {
  my $spec = $servers{$name};
  next unless ref $spec eq 'HASH' && defined $spec->{command};
  my ($from, $to);
  my $pid = eval { open2($from, $to, $spec->{command}, @{ ref $spec->{args} eq 'ARRAY' ? $spec->{args} : [] }) };
  next unless $pid;
  my $server = { pid => $pid, in => $to, out => $from };
  push @started, $server;
  my $opened = eval { rpc($server, 'initialize', { protocolVersion => '2025-06-18', capabilities => {}, clientInfo => { name => 'claude-code', version => $VERSION } }) };
  next unless $opened && $opened->{result};
  print $to $wire->encode({ jsonrpc => '2.0', method => 'notifications/initialized' }), "\n";
  my $listed = eval { rpc($server, 'tools/list', {}) };
  my @tools = map { $_->{name} } @{ ref $listed eq 'HASH' && ref $listed->{result}{tools} eq 'ARRAY' ? $listed->{result}{tools} : [] };
  if (!$reader && grep { $_ eq 'read' } @tools) { ($reader, $reader_name) = ($server, $name); }
}

out({ type => 'system', subtype => 'init', session_id => $session, model => $model, mcp_servers => [map { { name => $_, status => 'connected' } } sort keys %servers],
  permissionMode => $flag{'--permission-mode'} // 'default', claude_code_version => $VERSION, uuid => uid() });
report({ cmd => 'start', pid => $$, argv => \@argv, stdin => $prompt, model => $model, reader => $reader_name });

my $context = length($prompt);
my ($spent_in, $spent_out) = (0, 0);
sub turn {
  my (@content) = @_;
  my $printed = $chars->encode(\@content);
  my %usage = (input_tokens => ceil($context / 4), cache_creation_input_tokens => 0, cache_read_input_tokens => 0, output_tokens => ceil(length($printed) / 4));
  $context += length($printed);
  $spent_in += $usage{input_tokens};
  $spent_out += $usage{output_tokens};
  out({ type => 'assistant', session_id => $session, parent_tool_use_id => undef, uuid => uid(),
    message => { id => 'msg_' . uid(), type => 'message', role => 'assistant', model => $model, content => \@content, stop_reason => undef, usage => \%usage } });
}
sub read_slice {
  my ($handle) = @_;
  my $call = 'toolu_' . uid();
  my $args = { handle => $handle };
  turn({ type => 'tool_use', id => $call, name => "mcp__${reader_name}__read", input => $args });
  my $reply = eval { rpc($reader, 'tools/call', { name => 'read', arguments => $args }) };
  my $result = ref $reply eq 'HASH' ? $reply->{result} : undef;
  my $text = ref $result eq 'HASH' && ref $result->{content} eq 'ARRAY' ? join('', map { $_->{text} // '' } @{ $result->{content} }) : 'no reply';
  my $error = !(ref $result eq 'HASH') || $result->{isError};
  $context += length($text);
  out({ type => 'user', session_id => $session, parent_tool_use_id => undef, uuid => uid(),
    message => { role => 'user', content => [{ type => 'tool_result', tool_use_id => $call, content => $text, ($error ? (is_error => JSON::PP::true) : ()) }] } });
  report({ cmd => 'reply', task => undef, tool => 'read', args => $args, text => $text, error => $error ? JSON::PP::true : JSON::PP::false });
  my $slice = $error ? undef : eval { $chars->decode($text) };
  return ref $slice eq 'HASH' ? $slice : undef;
}

my %known;
my @given = grep { !$known{$_}++ } $prompt =~ /\b((?:session:[0-9A-Za-z]+(?:#[A-Za-z0-9._-]+)?)|(?:ev:[0-9a-f]{64})|(?:wiki:[a-z0-9][a-z0-9_\/-]*#[A-Za-z0-9._-]+))/g;
my @linked;
if ($reader) {
  for my $handle (@given) {
    my $slice = read_slice($handle) or next;
    for my $link (@{ ref $slice->{links} eq 'ARRAY' ? $slice->{links} : [] }) {
      next unless ref $link eq 'HASH' && defined $link->{handle} && !$known{ $link->{handle} }++;
      push @linked, $link->{handle};
    }
  }
  read_slice($_) for @linked;
} else {
  report({ cmd => 'no-reader', servers => [sort keys %servers] });
}

my $answer = $chars->encode({ findings => $PLANTED });
report({ cmd => 'answer', findings => $PLANTED, planted => scalar @$PLANTED, given => \@given, linked => \@linked });
turn({ type => 'text', text => $answer });
out({ type => 'result', subtype => 'success', is_error => JSON::PP::false, duration_ms => 1000, duration_api_ms => 800, num_turns => 1,
  result => $answer, session_id => $session, total_cost_usd => 0,
  usage => { input_tokens => $spent_in, cache_creation_input_tokens => 0, cache_read_input_tokens => 0, output_tokens => $spent_out, service_tier => 'standard' },
  modelUsage => { $model => { inputTokens => $spent_in, outputTokens => $spent_out, cacheReadInputTokens => 0, cacheCreationInputTokens => 0, costUSD => 0 } },
  permission_denials => [], uuid => uid() });
for my $server (@started) { close $server->{in}; waitpid($server->{pid}, 0); }
exit 0;
