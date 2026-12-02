type Minted = (repo: string) => Promise<string | undefined>;

export class GateTokens {
  private statusTokens?: Minted;
  private landingTokens?: Minted;

  constructor(private readonly minter: (landing?: boolean) => Minted) {}

  status(repo: string): Promise<string | undefined> {
    return (this.statusTokens ??= this.minter())(repo);
  }

  landing(repo: string): Promise<string | undefined> {
    return (this.landingTokens ??= this.minter(true))(repo);
  }
}
