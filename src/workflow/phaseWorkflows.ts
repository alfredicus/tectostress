// phaseWorkflows.ts
// Built-in workflows separating the data into 1, 2 or 3 tectonic phases (made in the app, exported,
// 10 Dec): each phase is an inversion fitting its best 20 data, the data it does not fit going to
// the next phase (ANGLE misfit criterion), all phases in one Compare results.
// They use the synthetic examples C-a, E-a and S-a (Data › Synthetic phases), loaded when opened.

import { Workflow } from './types';

export const ONE_PHASE: Workflow = {
    "schemaVersion": 1,
    "name": "One tectonic phase",
    "description": "Data separation into one tectonic phase",
    "nodes": [
        {
            "id": "data",
            "type": "data",
            "typeVersion": 1,
            "active": true,
            "scientificParams": {
                "files": [
                    {
                        "id": "synthetic_phases-compression-exact-1795602199172",
                        "name": "C-a Compression, exact (σ1 horizontal N–S, σ3 vertical, R = 0.5)",
                        "contentHash": "19c1fdf80d3ba9",
                        "rowCount": 20
                    },
                    {
                        "id": "synthetic_phases-extension-exact-1795602199174",
                        "name": "E-a Extension, exact (σ1 vertical, σ3 horizontal E–W, R = 0.5)",
                        "contentHash": "0947080bc8b925",
                        "rowCount": 20
                    },
                    {
                        "id": "synthetic_phases-strikeslip-exact-1795602199175",
                        "name": "S-a Strike-slip, exact (σ1 horizontal N045, σ3 horizontal N135, R = 0.5)",
                        "contentHash": "1bbc3c7501fe00",
                        "rowCount": 20
                    }
                ]
            },
            "presentationParams": {},
            "position": {
                "x": -528,
                "y": -160
            }
        },
        {
            "id": "angle-1",
            "type": "inversion",
            "typeVersion": 2,
            "active": true,
            "scientificParams": {
                "method": "Monte Carlo (Euler)",
                "misfitCriterion": "ANGLE",
                "methodParams": {
                    "nbRandomTrials": 20000
                },
                "fitted": 20,
                "fittedUnit": "count"
            },
            "presentationParams": {},
            "position": {
                "x": -320,
                "y": -160
            }
        },
        {
            "id": "compare-angle",
            "type": "view.compare",
            "typeVersion": 1,
            "active": true,
            "scientificParams": {},
            "presentationParams": {
                "state": null,
                "items": [
                    "table",
                    "angles",
                    "axes",
                    "misfit",
                    "mohr"
                ],
                "itemSettings": {
                    "mohr": {
                        "fitted": true,
                        "notFitted": false,
                        "numbers": true,
                        "byType": true,
                        "pointSize": 6.5
                    },
                    "misfit": {
                        "fitted": true,
                        "notFitted": true,
                        "binWidth": 10,
                        "maxAngle": 90,
                        "mean": true,
                        "byType": false
                    }
                }
            },
            "position": {
                "x": -32,
                "y": -176
            }
        }
    ],
    "edges": [
        {
            "id": "e1",
            "source": "data",
            "sourcePort": "out",
            "target": "angle-1",
            "targetPort": "in"
        },
        {
            "id": "e2",
            "source": "angle-1",
            "sourcePort": "out",
            "target": "compare-angle",
            "targetPort": "in"
        }
    ]
};

export const TWO_PHASES: Workflow = {
    "schemaVersion": 1,
    "name": "Two tectonic phases",
    "description": "Data separation into two tectonic phases",
    "nodes": [
        {
            "id": "data",
            "type": "data",
            "typeVersion": 1,
            "active": true,
            "scientificParams": {
                "files": [
                    {
                        "id": "synthetic_phases-compression-exact-1795602199172",
                        "name": "C-a Compression, exact (σ1 horizontal N–S, σ3 vertical, R = 0.5)",
                        "contentHash": "19c1fdf80d3ba9",
                        "rowCount": 20
                    },
                    {
                        "id": "synthetic_phases-extension-exact-1795602199174",
                        "name": "E-a Extension, exact (σ1 vertical, σ3 horizontal E–W, R = 0.5)",
                        "contentHash": "0947080bc8b925",
                        "rowCount": 20
                    },
                    {
                        "id": "synthetic_phases-strikeslip-exact-1795602199175",
                        "name": "S-a Strike-slip, exact (σ1 horizontal N045, σ3 horizontal N135, R = 0.5)",
                        "contentHash": "1bbc3c7501fe00",
                        "rowCount": 20
                    }
                ]
            },
            "presentationParams": {},
            "position": {
                "x": -544,
                "y": -144
            }
        },
        {
            "id": "angle-1",
            "type": "inversion",
            "typeVersion": 2,
            "active": true,
            "scientificParams": {
                "method": "Monte Carlo (Euler)",
                "misfitCriterion": "ANGLE",
                "methodParams": {
                    "nbRandomTrials": 20000
                },
                "fitted": 20,
                "fittedUnit": "count"
            },
            "presentationParams": {},
            "position": {
                "x": -320,
                "y": -160
            }
        },
        {
            "id": "angle-2",
            "type": "inversion",
            "typeVersion": 2,
            "active": true,
            "scientificParams": {
                "method": "Monte Carlo (Euler)",
                "misfitCriterion": "ANGLE",
                "methodParams": {
                    "nbRandomTrials": 20000
                },
                "fitted": 20,
                "fittedUnit": "count"
            },
            "presentationParams": {},
            "position": {
                "x": -64,
                "y": -160
            }
        },
        {
            "id": "compare-angle",
            "type": "view.compare",
            "typeVersion": 1,
            "active": true,
            "scientificParams": {},
            "presentationParams": {
                "state": null,
                "items": [
                    "table",
                    "angles",
                    "axes",
                    "misfit",
                    "mohr"
                ],
                "itemSettings": {
                    "mohr": {
                        "fitted": true,
                        "notFitted": false,
                        "numbers": true,
                        "byType": true,
                        "pointSize": 6.5
                    },
                    "misfit": {
                        "fitted": true,
                        "notFitted": true,
                        "binWidth": 10,
                        "maxAngle": 90,
                        "mean": true,
                        "byType": false
                    }
                }
            },
            "position": {
                "x": 320,
                "y": -144
            }
        }
    ],
    "edges": [
        {
            "id": "e1",
            "source": "data",
            "sourcePort": "out",
            "target": "angle-1",
            "targetPort": "in"
        },
        {
            "id": "e2",
            "source": "angle-1",
            "sourcePort": "out",
            "target": "compare-angle",
            "targetPort": "in"
        },
        {
            "id": "e3",
            "source": "angle-2",
            "sourcePort": "out",
            "target": "compare-angle",
            "targetPort": "in"
        },
        {
            "id": "e4",
            "source": "angle-1",
            "sourcePort": "notFitted",
            "target": "angle-2",
            "targetPort": "in"
        }
    ]
};

export const THREE_PHASES: Workflow = {
    "schemaVersion": 1,
    "name": "Three tectonic phases",
    "description": "Data separation into three tectonic phases",
    "nodes": [
        {
            "id": "data",
            "type": "data",
            "typeVersion": 1,
            "active": true,
            "scientificParams": {
                "files": [
                    {
                        "id": "synthetic_phases-compression-exact-1795602199172",
                        "name": "C-a Compression, exact (σ1 horizontal N–S, σ3 vertical, R = 0.5)",
                        "contentHash": "19c1fdf80d3ba9",
                        "rowCount": 20
                    },
                    {
                        "id": "synthetic_phases-extension-exact-1795602199174",
                        "name": "E-a Extension, exact (σ1 vertical, σ3 horizontal E–W, R = 0.5)",
                        "contentHash": "0947080bc8b925",
                        "rowCount": 20
                    },
                    {
                        "id": "synthetic_phases-strikeslip-exact-1795602199175",
                        "name": "S-a Strike-slip, exact (σ1 horizontal N045, σ3 horizontal N135, R = 0.5)",
                        "contentHash": "1bbc3c7501fe00",
                        "rowCount": 20
                    }
                ]
            },
            "presentationParams": {},
            "position": {
                "x": -528,
                "y": -160
            }
        },
        {
            "id": "angle-1",
            "type": "inversion",
            "typeVersion": 2,
            "active": true,
            "scientificParams": {
                "method": "Monte Carlo (Euler)",
                "misfitCriterion": "ANGLE",
                "methodParams": {
                    "nbRandomTrials": 20000
                },
                "fitted": 20,
                "fittedUnit": "count"
            },
            "presentationParams": {},
            "position": {
                "x": -320,
                "y": -160
            }
        },
        {
            "id": "angle-2",
            "type": "inversion",
            "typeVersion": 2,
            "active": true,
            "scientificParams": {
                "method": "Monte Carlo (Euler)",
                "misfitCriterion": "ANGLE",
                "methodParams": {
                    "nbRandomTrials": 20000
                },
                "fitted": 20,
                "fittedUnit": "count"
            },
            "presentationParams": {},
            "position": {
                "x": -64,
                "y": -160
            }
        },
        {
            "id": "compare-angle",
            "type": "view.compare",
            "typeVersion": 1,
            "active": true,
            "scientificParams": {},
            "presentationParams": {
                "state": null,
                "items": [
                    "table",
                    "angles",
                    "axes",
                    "misfit",
                    "mohr"
                ],
                "itemSettings": {
                    "mohr": {
                        "fitted": true,
                        "notFitted": false,
                        "numbers": true,
                        "byType": true,
                        "pointSize": 6.5
                    },
                    "misfit": {
                        "fitted": true,
                        "notFitted": true,
                        "binWidth": 10,
                        "maxAngle": 90,
                        "mean": true,
                        "byType": false
                    }
                }
            },
            "position": {
                "x": 528,
                "y": -128
            }
        },
        {
            "id": "angle-3",
            "type": "inversion",
            "typeVersion": 2,
            "active": true,
            "scientificParams": {
                "method": "Monte Carlo (Euler)",
                "misfitCriterion": "ANGLE",
                "methodParams": {
                    "nbRandomTrials": 20000
                },
                "fitted": 100,
                "fittedUnit": "percent"
            },
            "presentationParams": {},
            "position": {
                "x": 176,
                "y": -160
            }
        }
    ],
    "edges": [
        {
            "id": "e1",
            "source": "data",
            "sourcePort": "out",
            "target": "angle-1",
            "targetPort": "in"
        },
        {
            "id": "e2",
            "source": "angle-1",
            "sourcePort": "out",
            "target": "compare-angle",
            "targetPort": "in"
        },
        {
            "id": "e3",
            "source": "angle-2",
            "sourcePort": "out",
            "target": "compare-angle",
            "targetPort": "in"
        },
        {
            "id": "e4",
            "source": "angle-3",
            "sourcePort": "out",
            "target": "compare-angle",
            "targetPort": "in"
        },
        {
            "id": "e5",
            "source": "angle-1",
            "sourcePort": "notFitted",
            "target": "angle-2",
            "targetPort": "in"
        },
        {
            "id": "e6",
            "source": "angle-2",
            "sourcePort": "notFitted",
            "target": "angle-3",
            "targetPort": "in"
        }
    ]
};
