export class BTreapNode {
    constructor(label) {
        this.label = label;
        this.treapNodes = new Map();
        this.parentLabel = null;
    }
}
